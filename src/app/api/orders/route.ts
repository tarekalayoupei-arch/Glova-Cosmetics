import { NextResponse } from "next/server";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { orders, products } from "@/db/schema";
import { orderRequestsEnabled } from "@/lib/order-requests";
import { getSettings } from "@/lib/settings";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export async function POST(req: Request) {
  // Ordering is on when the env flag or the dashboard setting is on.
  const orderingActive = orderRequestsEnabled() || (await getSettings()).enableOrdering === "true";
  if (!orderingActive) {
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
    const rows = await db.select().from(products).where(inArray(products.id, [...quantities.keys()]));
    if (rows.length !== quantities.size || rows.some((p) => !p.visible || p.price < 0 || (p.stock !== null && quantities.get(p.id)! > p.stock))) {
      return NextResponse.json({ error: "A product in your bag is no longer available. Refresh the collection and try again." }, { status: 409 });
    }
    // Store a product snapshot and compute totals only from trusted database prices.
    const items = rows.map((p) => ({ id: p.id, qty: quantities.get(p.id)!, name: p.name, brand: p.brand, size: p.size, price: p.price }));
    const total = items.reduce((sum, item) => sum + item.price * item.qty, 0);
    if (!Number.isSafeInteger(total) || total > 2147483647) {
      return NextResponse.json({ error: "Please contact Glova directly for an order of this size." }, { status: 400 });
    }
    const [order] = await db.insert(orders).values({ name, email, address: `${address} · Phone: ${phone}`, items: JSON.stringify(items), total }).returning({ id: orders.id });
    return NextResponse.json({ id: order.id, total }, { status: 201 });
  } catch {
    console.error("Unable to save order in the database");
    return NextResponse.json({ error: "Your order could not be saved. Please try again shortly." }, { status: 500 });
  }
}
