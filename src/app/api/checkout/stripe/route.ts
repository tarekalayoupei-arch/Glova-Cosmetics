import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { orders, products } from "@/db/schema";
import { orderRequestsEnabled } from "@/lib/order-requests";
import { getSettings } from "@/lib/settings";
import { siteUrl } from "@/lib/site-url";
import { claimOrderStock, getPromos, recordOrder, releaseOrderStock, soldOutMessage, usePromo } from "@/lib/operations";
import { quoteOrder, shippingSettings } from "@/lib/pricing";
import { notifyAdmin } from "@/lib/notify";

const STRIPE_API = "https://api.stripe.com/v1";
/** Stored in front of the delivery address until the payment is confirmed in Stripe. */
const PENDING_MARKER = "[Card Payment - Pending]";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/** Public address the customer is sent back to after Stripe Checkout. */
function returnUrlOrigin(req: Request): string {
  try {
    const origin = new URL(req.url).origin;
    const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
    return local ? siteUrl() : origin;
  } catch {
    return siteUrl();
  }
}

/** Card / Apple Pay checkout. Creates a Stripe Checkout Session with plain fetch (no Stripe package). */
export async function POST(req: Request) {
  // Checked before anything is written, so no pending order exists without a working Stripe connection.
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    return NextResponse.json(
      { code: "STRIPE_NOT_CONFIGURED", error: "Online card payment is being activated shortly. Please choose Cash on Delivery or WhatsApp to complete your order right now." },
      { status: 503 },
    );
  }
  if (!(orderRequestsEnabled() || (await getSettings()).enableOrdering === "true")) {
    return NextResponse.json({ error: "Please contact Glova for pricing and availability." }, { status: 403 });
  }
  let body: unknown;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "Please send a valid order." }, { status: 400 }); }
  if (!isRecord(body)) return NextResponse.json({ error: "Please send a valid order." }, { status: 400 });
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const address = typeof body.address === "string" ? body.address.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const phoneDigits = phone.replace(/\D/g, "");
  if (!name || name.length > 120 || !/^\S+@\S+\.\S+$/.test(email) || email.length > 254 || !address || address.length > 1500 || !/^[+\d][\d\s().-]{5,29}$/.test(phone) || phoneDigits.length < 6 || phoneDigits.length > 15) {
    return NextResponse.json({ error: "Please provide your name, a valid email, phone number, and delivery address." }, { status: 400 });
  }
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 50) {
    return NextResponse.json({ error: "Please add between 1 and 50 different products to your bag." }, { status: 400 });
  }
  const quantities = new Map<number, number>();
  for (const item of body.items) {
    if (!isRecord(item) || typeof item.id !== "number" || !Number.isSafeInteger(item.id) || item.id <= 0 || typeof item.qty !== "number" || !Number.isInteger(item.qty) || item.qty < 1 || item.qty > 99) {
      return NextResponse.json({ error: "Each product must have a quantity between 1 and 99." }, { status: 400 });
    }
    const qty = (quantities.get(item.id) || 0) + item.qty;
    if (qty > 99) return NextResponse.json({ error: "For quantities above 99, please contact Glova for a wholesale enquiry." }, { status: 400 });
    quantities.set(item.id, qty);
  }

  try {
    // Prices and availability come from the database, never from the browser.
    const rows = await db.select().from(products).where(inArray(products.id, [...quantities.keys()]));
    if (rows.length !== quantities.size || rows.some((p) => !p.visible || p.price < 0)) {
      return NextResponse.json({ error: "A product in your bag is no longer available. Refresh the collection and try again." }, { status: 409 });
    }
    const items = rows.map((p) => ({ id: p.id, qty: quantities.get(p.id)!, name: p.name, brand: p.brand, size: p.size, price: p.price }));
    // Discount, delivery fee and total are calculated here with the same rule the bag shows.
    const quote = quoteOrder(items, await getPromos(), typeof body.promo === "string" ? body.promo : "", shippingSettings(await getSettings()));
    if (!Number.isSafeInteger(quote.total) || quote.total > 2147483647) {
      return NextResponse.json({ error: "Please contact Glova directly for an order of this size." }, { status: 400 });
    }

    // FIRST TO COMPLETE CHECKOUT WINS. Claim the live units atomically before the pending order is
    // written, so two shoppers can never both buy the last unit.
    const claim = await claimOrderStock(items);
    if (!claim.ok) {
      return NextResponse.json({ error: soldOutMessage(claim.soldOut), soldOut: claim.soldOut }, { status: 409 });
    }

    // Save the order first, marked as pending, so its number travels with the Stripe session.
    // If the write fails the claimed units are released again, so stock is never held by nothing.
    let order: { id: number };
    try {
      [order] = await db
        .insert(orders)
        .values({ name, email, address: `${PENDING_MARKER} ${address} · Phone: ${phone}`, items: JSON.stringify(items), total: quote.total })
        .returning({ id: orders.id });
    } catch (insertError) {
      await releaseOrderStock(items);
      throw insertError;
    }
    await recordOrder(order.id, "card", quote.promo?.code ?? "");

    // Create the Checkout Session. Database prices are integer fils, which is Stripe's unit for AED.
    const origin = returnUrlOrigin(req);
    const form = new URLSearchParams();
    form.set("mode", "payment");
    form.set("customer_email", email);
    form.set("billing_address_collection", "auto");
    form.append("payment_method_types[]", "card");
    items.forEach((item, index) => {
      form.set(`line_items[${index}][quantity]`, String(item.qty));
      form.set(`line_items[${index}][price_data][currency]`, "aed");
      form.set(`line_items[${index}][price_data][unit_amount]`, String(item.price));
      form.set(`line_items[${index}][price_data][product_data][name]`, `${item.brand} ${item.name}${item.size ? ` (${item.size})` : ""}`.slice(0, 200));
    });
    if (quote.shipping > 0) {
      const index = items.length;
      form.set(`line_items[${index}][quantity]`, "1");
      form.set(`line_items[${index}][price_data][currency]`, "aed");
      form.set(`line_items[${index}][price_data][unit_amount]`, String(quote.shipping));
      form.set(`line_items[${index}][price_data][product_data][name]`, "Delivery within the UAE");
    }
    form.set("metadata[order_id]", String(order.id));
    form.set("payment_intent_data[description]", `Glova Cosmetics order #${order.id}`);
    form.set("payment_intent_data[metadata][order_id]", String(order.id));
    form.set("success_url", `${origin}/?paid=1&order=${order.id}&session_id={CHECKOUT_SESSION_ID}`);
    form.set("cancel_url", `${origin}/?canceled=1&order=${order.id}`);

    const headers = { Authorization: `Bearer ${secretKey}`, "Content-Type": "application/x-www-form-urlencoded" };
    let status = 0;
    let url = "";
    try {
      if (quote.discount > 0 && quote.promo) {
        // A one-use coupon for the exact discount calculated here, so Stripe charges exactly the total shown to the customer.
        const couponForm = new URLSearchParams({ duration: "once", amount_off: String(quote.discount), currency: "aed", name: `Promo ${quote.promo.code}` });
        const couponResponse = await fetch(`${STRIPE_API}/coupons`, { method: "POST", headers, body: couponForm.toString(), cache: "no-store" });
        const coupon: unknown = await couponResponse.json();
        const couponId = isRecord(coupon) && typeof coupon.id === "string" ? coupon.id : "";
        if (!couponResponse.ok || !couponId) throw new Error("Coupon was not created");
        form.append("discounts[0][coupon]", couponId);
      }
      const response = await fetch(`${STRIPE_API}/checkout/sessions`, { method: "POST", headers, body: form.toString(), cache: "no-store" });
      status = response.status;
      const session: unknown = await response.json();
      url = isRecord(session) && typeof session.url === "string" ? session.url : "";
    } catch {
      /* Handled below: the pending order is removed. */
    }
    if (status < 200 || status > 299 || !/^https:\/\//.test(url)) {
      // Undo the pending order so the dashboard is not left with an order that can never be paid,
      // and put the claimed units back so another shopper can buy them.
      try {
        await db.delete(orders).where(eq(orders.id, order.id));
      } catch {
        /* The order simply stays marked as pending. */
      }
      await releaseOrderStock(items);
      console.error("Stripe Checkout session was not created (HTTP " + status + ")");
      return NextResponse.json({ error: "Your card payment could not be started. Please choose Cash on Delivery or try again shortly." }, { status: 502 });
    }
    await usePromo(quote.promo);
    // The team is e-mailed about each new order. Nothing is sent while e-mail is not configured.
    await notifyAdmin("order", `New order #${order.id} — card payment started`, [`Customer: ${name}`, `E-mail: ${email}`, `Phone: ${phone}`, `Address: ${address}`, "", ...items.map((item) => `${item.qty} × ${item.brand} ${item.name}`), "", `Total: ${(quote.total / 100).toFixed(2)} AED`, "", "Confirm the payment in Stripe before dispatching."]);
    return NextResponse.json({ url, orderId: order.id, total: quote.total }, { status: 201 });
  } catch {
    console.error("Unable to start the card order in the database");
    return NextResponse.json({ error: "Your order could not be saved. Please try again shortly." }, { status: 500 });
  }
}
