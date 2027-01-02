import { NextResponse } from "next/server";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { orders, products } from "@/db/schema";
import { orderRequestsEnabled } from "@/lib/order-requests";
import { getSettings } from "@/lib/settings";
import { claimOrderStock, ensureOrdersWaybillAndOtp, getPromos, getOrderMeta, orderLines, phoneOf, recordOrder, releaseOrderStock, soldOutMessage, usePromo } from "@/lib/operations";
import { quoteOrder, shippingSettings } from "@/lib/pricing";
import { notifyAdmin, notifyCustomerOrderConfirmation } from "@/lib/notify";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export async function POST(req: Request) {
  if (!orderRequestsEnabled()) {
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
    const currency = (await getSettings()).currency;

    // FIRST TO COMPLETE CHECKOUT WINS. The bag never reserved anything, so the live units are
    // claimed here with one conditional UPDATE per product. A shopper who loses the race gets a
    // clear sold-out notice instead of an order that cannot be fulfilled.
    const claim = await claimOrderStock(items);
    if (!claim.ok) {
      return NextResponse.json({ error: soldOutMessage(claim.soldOut), soldOut: claim.soldOut }, { status: 409 });
    }

    let order: typeof orders.$inferSelect;
    try {
      [order] = await db.insert(orders).values({ name, email, address: `${address} · Phone: ${phone}`, items: JSON.stringify(items), total: quote.total }).returning();
    } catch (insertError) {
      // The order was not written, so the claimed units go straight back on the shelf.
      await releaseOrderStock(items);
      throw insertError;
    }
    await recordOrder(order.id, "cod", quote.promo?.code ?? "");
    await usePromo(quote.promo);
    // The sequential Glova waybill and the secret 4-digit Customer Delivery OTP are generated and
    // persisted BEFORE any e-mail leaves the server, so every customer e-mail can carry both codes.
    await ensureOrdersWaybillAndOtp([{ id: order.id, createdAt: order.createdAt, address: order.address }]);
    const meta = await getOrderMeta();
    const waybill = meta[order.id]?.waybill || "";
    const deliveryOtp = meta[order.id]?.deliveryOtp || "";
    const confirmationOrder = {
      id: order.id, name: order.name, email: order.email, address: order.address,
      total: order.total, createdAt: order.createdAt, payment: "cod", promo: quote.promo?.code ?? "",
      items: orderLines(order), phone: phoneOf(order.address), waybill, deliveryOtp,
    };
    // The customer order confirmation / invoice e-mail — with the Delivery Verification PIN box.
    const customerEmail = await notifyCustomerOrderConfirmation(confirmationOrder, waybill);
    if (!customerEmail.ok && customerEmail.error) console.error(`Order confirmation e-mail for #${order.id}: ${customerEmail.error}`);
    // The team is e-mailed about each new order. Nothing is sent while e-mail is not configured.
    await notifyAdmin("order", `New order #${order.id} — cash on delivery`, [`Customer: ${name}`, `E-mail: ${email}`, `Phone: ${phone}`, `Address: ${address}`, "", ...items.map((item) => `${item.qty} × ${item.brand} ${item.name}`), "", `Total: ${currency}${(quote.total / 100).toFixed(2)}`, "", `Glova Waybill: ${waybill || "(assigned)"}`, `Customer Delivery OTP: ${deliveryOtp || "(pending)"}`]);
    return NextResponse.json({ id: order.id, total: quote.total, waybill, deliveryOtp }, { status: 201 });
  } catch {
    console.error("Unable to save order in the database");
    return NextResponse.json({ error: "Your order could not be saved. Please try again shortly." }, { status: 500 });
  }
}
