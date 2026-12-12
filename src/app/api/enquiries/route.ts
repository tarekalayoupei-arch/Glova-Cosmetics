import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { enquiries, products } from "@/db/schema";
import { notifyAdmin } from "@/lib/notify";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export async function POST(req: Request) {
  let body: unknown;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "Please send a valid enquiry." }, { status: 400 }); }

  if (!isRecord(body)) return NextResponse.json({ error: "Please send a valid enquiry." }, { status: 400 });
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const type = typeof body.type === "string" && ["general", "product", "wholesale", "brand_supply"].includes(body.type) ? body.type : "general";
  const subject = typeof body.subject === "string" ? body.subject.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const productId = body.productId === null || body.productId === undefined || body.productId === "" ? null : Number(body.productId);

  if (!name || name.length > 120 || !/^\S+@\S+\.\S+$/.test(email) || email.length > 254 || phone.length > 60 || !subject || subject.length > 180 || !message || message.length > 4000) {
    return NextResponse.json({ error: "Please provide your name, a valid email, subject, and message." }, { status: 400 });
  }
  if (productId !== null && (!Number.isSafeInteger(productId) || productId <= 0)) {
    return NextResponse.json({ error: "The selected product is no longer available." }, { status: 400 });
  }

  try {
    if (productId !== null) {
      const [product] = await db.select({ id: products.id }).from(products).where(eq(products.id, productId)).limit(1);
      if (!product) return NextResponse.json({ error: "The selected product is no longer available." }, { status: 400 });
    }
    const [enquiry] = await db.insert(enquiries).values({ name, email, phone, type, productId, subject, message }).returning({ id: enquiries.id });
    // The team is e-mailed about each new enquiry. Nothing is sent while e-mail is not configured.
    await notifyAdmin(type === "wholesale" ? "wholesale" : type === "brand_supply" ? "brand_supply" : "contact", `New enquiry: ${subject}`, [`From: ${name} <${email}>`, phone ? `Phone: ${phone}` : "", "", message]);
    return NextResponse.json({ id: enquiry.id }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Your enquiry could not be saved. Please try again shortly." }, { status: 500 });
  }
}
