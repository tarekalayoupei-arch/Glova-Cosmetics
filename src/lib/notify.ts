import { getSettings, type SiteSettings } from "./settings";
import { generateOrderInvoicePdfBase64 } from "./invoice-pdf";
import type { InvoiceOrder } from "./invoice-pdf";

export type AlertKind = "order" | "wholesale" | "brand_supply" | "contact";
export type AlertResult = { ok: boolean; reason?: "disabled" | "no_key" | "no_recipient" | "failed"; message?: string };

/** The admin checkbox that belongs to each kind of alert. */
const SWITCH: Record<AlertKind, keyof SiteSettings> = {
  order: "alertOnNewOrder",
  wholesale: "alertOnWholesale",
  brand_supply: "alertOnBrandSupply",
  contact: "alertOnContact",
};

/** Where alerts go: the hosting variable first, then the address saved in the admin, then the contact e-mail. */
export function alertRecipient(settings: SiteSettings): string {
  return process.env.ADMIN_ALERT_EMAIL?.trim() || settings.alertRecipientEmail?.trim() || settings.contactEmail?.trim() || "";
}

async function resendErrorMessage(response: Response): Promise<string> {
  const fallback = `Resend request failed (HTTP ${response.status}).`;
  try {
    const text = await response.text();
    if (!text) return fallback;
    try {
      const data = JSON.parse(text) as { message?: string; error?: string | { message?: string } };
      if (data.message) return data.message;
      if (typeof data.error === "string") return data.error;
      if (data.error?.message) return data.error.message;
      return text;
    } catch {
      return text;
    }
  } catch {
    return fallback;
  }
}

async function deliver(to: string, subject: string, lines: string[]): Promise<AlertResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return { ok: false, reason: "no_key" };
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || process.env.RESEND_FROM || "Glova Cosmetics <orders@glova.ae>",
        to: [to],
        subject,
        text: lines.filter(Boolean).join("\n"),
      }),
      cache: "no-store",
    });
    return response.ok ? { ok: true } : { ok: false, reason: "failed", message: await resendErrorMessage(response) };
  } catch {
    return { ok: false, reason: "failed" }; // An alert problem must never stop an order or an enquiry.
  }
}

/**
 * E-mails the team through the Resend API. It follows the on/off switch and the checkbox for
 * this kind of alert, both saved in the admin. Never throws.
 */
export async function notifyAdmin(kind: AlertKind, subject: string, lines: string[]): Promise<AlertResult> {
  try {
    const settings = await getSettings();
    if (settings.emailAlertsEnabled === "false" || settings[SWITCH[kind]] === "false") return { ok: false, reason: "disabled" };
    const to = alertRecipient(settings);
    if (!to) return { ok: false, reason: "no_recipient" };
    return await deliver(to, subject, lines);
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/** Sends a sample alert to the saved recipient, whatever the alert checkboxes are set to. */
export async function sendTestAlert(): Promise<{ ok: boolean; message: string }> {
  let settings: SiteSettings;
  try {
    settings = await getSettings();
  } catch {
    return { ok: false, message: "Not sent: the settings could not be read." };
  }
  const to = alertRecipient(settings);
  if (!to) return { ok: false, message: "Not sent: enter a notification e-mail below and save." };
  if (!process.env.RESEND_API_KEY?.trim()) return { ok: false, message: "Not sent: RESEND_API_KEY is not set in your hosting dashboard yet." };
  const result = await deliver(to, "Glova Cosmetics — test alert", [
    "This is a test alert from the Glova admin.",
    "",
    "If you received this e-mail, order and enquiry alerts are working.",
  ]);
  return result.ok
    ? { ok: true, message: `Test e-mail sent to ${to}.` }
    : { ok: false, message: result.message || "The e-mail service did not accept the test. Check RESEND_API_KEY and the sender address in Resend." };
}

export type CustomerOrderStatus = "packing" | "out";
export type CustomerNotifyResult = { ok: boolean; error?: string; sentAt?: string; status: CustomerOrderStatus };
type CustomerOrder = InvoiceOrder & { name?: string | null; deliveryOtp?: string | null; waybill?: string | null };
const htmlEscape = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] || char);

/** A clean 4-digit Customer Delivery OTP (1000–9999) or "" when the order has none yet. */
export function cleanDeliveryOtp(raw: unknown): string {
  const value = String(raw ?? "").trim();
  return /^\d{4}$/.test(value) ? value : "";
}

/** The sequential Glova waybill (`G-YYYY-XXXXX`) shown to the customer, falling back to the courier AWB. */
export function customerWaybill(order: { waybill?: string | null; awb?: string | null; id: number; createdAt?: string | Date }, fallbackAwb = ""): string {
  const candidates = [order.waybill, fallbackAwb, order.awb].map((value) => String(value ?? "").trim());
  const waybill = candidates.find((value) => /^G-\d{4}-\d{5,}$/.test(value));
  if (waybill) return waybill;
  return `G-${new Date(order.createdAt || Date.now()).getUTCFullYear() || 2026}-${String(100 + Math.max(1, order.id)).padStart(5, "0")}`;
}

const PIN_NOTE = "Please share this 4-digit PIN with our courier upon receiving your package.";

/** The prominent dark "Delivery Verification PIN" box that carries the secret 4-digit OTP. */
function deliveryPinBox(otp: string): string {
  if (!otp) return "";
  return `<div style="margin:22px 0 0;padding:22px 18px;border-radius:16px;background:#2e1520;text-align:center"><p style="margin:0 0 10px;color:#e8c9be;font-size:12px;letter-spacing:2.5px;text-transform:uppercase">Your Delivery Verification PIN</p><p style="margin:0;font-family:Georgia,serif;font-size:40px;line-height:1;letter-spacing:10px;color:#ffffff"><strong>${htmlEscape(otp)}</strong></p><p style="margin:14px 0 0;font-size:13px;line-height:1.7;color:#f3ddd5">${PIN_NOTE}</p></div>`;
}

/** The light strip that repeats the sequential Glova Waybill Number next to the PIN. */
function waybillBox(waybill: string): string {
  if (!waybill) return "";
  return `<div style="margin:14px 0 0;padding:16px 18px;border-radius:14px;background:#fdf0eb;border:1px solid #dfc1b5"><p style="margin:0 0 6px;color:#6b5a56;font-size:12px;letter-spacing:1px;text-transform:uppercase">Glova Waybill Number</p><strong style="display:block;font-size:19px;letter-spacing:1.5px;color:#9a5d52">${htmlEscape(waybill)}</strong></div>`;
}

/** Plain-text twin of the PIN box, used for the text/plain part of every customer e-mail. */
function deliveryPinText(otp: string, waybill: string): string[] {
  if (!otp) return [];
  return ["", `Your Delivery Verification PIN: ${otp}`, PIN_NOTE, `Glova Waybill Number: ${waybill}`];
}

/**
 * The very first customer e-mail: the order confirmation / invoice. It is dispatched only after the
 * sequential Glova waybill and the secret 4-digit Customer Delivery OTP have been generated and
 * persisted, so the customer always receives the PIN together with the waybill number.
 */
export async function notifyCustomerOrderConfirmation(order: CustomerOrder, waybill = ""): Promise<CustomerNotifyResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return { ok: false, error: "RESEND_API_KEY is not configured.", status: "packing" };
  const email = order.email?.trim();
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) return { ok: false, error: "This order has no valid customer email.", status: "packing" };
  const otp = cleanDeliveryOtp(order.deliveryOtp);
  const code = waybill || customerWaybill(order);
  const currency = (await getSettings()).currency || "AED";
  const lines = order.items.map((item) => ({ name: item.name, brand: item.brand, size: item.size, qty: item.qty, price: item.price }));
  const rows = lines.map((line) => `<tr><td style="padding:10px 0;border-bottom:1px solid #f0e3de;font-size:14px">${htmlEscape(`${line.qty} × ${line.brand ? `${line.brand} ` : ""}${line.name}${line.size ? ` · ${line.size}` : ""}`)}</td><td style="padding:10px 0;border-bottom:1px solid #f0e3de;font-size:14px;text-align:right;white-space:nowrap">${htmlEscape(currency)}${(line.price * line.qty / 100).toFixed(2)}</td></tr>`).join("");
  const paidByCard = String(order.payment).toLowerCase() === "card";
  const html = `<!doctype html><html><body style="margin:0;background:#fdfaf8;font-family:Arial,sans-serif;color:#2e1520"><div style="max-width:600px;margin:auto;padding:30px 18px"><div style="background:#fff;border:1px solid #e8d8d2;border-radius:22px;padding:32px"><p style="color:#9a5d52;font-size:12px;letter-spacing:3px;text-transform:uppercase">Glova Cosmetics</p><h1 style="font-family:Georgia,serif;font-style:italic;font-weight:400;color:#9a5d52;font-size:30px;margin:12px 0 20px">Thank you for your order</h1><p style="font-size:15px;line-height:1.8">Dear ${htmlEscape(order.name || "Glova customer")},</p><p style="font-size:15px;line-height:1.8">Your Glova Cosmetics order <strong>#${htmlEscape(order.id)}</strong> has been received and confirmed${paidByCard ? " and paid in full" : ""}. Your tax invoice is attached to this e-mail.</p>${waybillBox(code)}${deliveryPinBox(otp)}<div style="margin:24px 0 0"><table style="width:100%;border-collapse:collapse">${rows}<tr><td style="padding:14px 0;font-size:16px"><strong>Order total</strong></td><td style="padding:14px 0;font-size:16px;text-align:right;white-space:nowrap"><strong>${htmlEscape(currency)}${(order.total / 100).toFixed(2)}</strong></td></tr></table></div><p style="margin-top:20px;font-size:13px;line-height:1.7;color:#6b5a56">Delivery address: ${htmlEscape(String(order.address || "").replace(/\s*·\s*Phone:[^·]+/gi, ""))}<br>${paidByCard ? "Paid by card — nothing more to pay on delivery." : "Cash on delivery — please have the exact amount ready for the courier."}<br>Thank you for choosing authentic Korean beauty with Glova Cosmetics.<br>Business Bay, Dubai, UAE · glova.ae</p></div></div></body></html>`;
  const textLines = [
    `Thank you for your Glova Cosmetics order #${order.id}.`,
    `Glova Waybill Number: ${code}`,
    ...deliveryPinText(otp, code),
    "",
    ...lines.map((line) => `${line.qty} × ${line.brand ? `${line.brand} ` : ""}${line.name}${line.size ? ` · ${line.size}` : ""} — ${currency}${(line.price * line.qty / 100).toFixed(2)}`),
    `Order total: ${currency}${(order.total / 100).toFixed(2)}`,
  ];
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || process.env.RESEND_FROM || "Glova Cosmetics <orders@glova.ae>",
        to: [email],
        subject: `Glova order #${order.id} confirmed — Waybill ${code}${otp ? ` · Delivery PIN ${otp}` : ""}`,
        html,
        text: textLines.join("\n"),
        attachments: [{ filename: `Glova-Invoice-#${order.id}.pdf`, content: generateOrderInvoicePdfBase64(order, await getSettings()) }],
      }),
      cache: "no-store",
    });
    return response.ok ? { ok: true, sentAt: new Date().toISOString(), status: "packing" } : { ok: false, error: await resendErrorMessage(response), status: "packing" };
  } catch {
    return { ok: false, error: "The email service could not be reached.", status: "packing" };
  }
}

/** Sends the customer-facing packed/shipped HTML update directly to the order email. */
export async function notifyCustomerOrderStatus(order: CustomerOrder, newStatus: CustomerOrderStatus, courier = "", awb = ""): Promise<CustomerNotifyResult> {
  if (newStatus !== "packing" && newStatus !== "out") return { ok: false, error: "Unsupported customer status.", status: newStatus };
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return { ok: false, error: "RESEND_API_KEY is not configured.", status: newStatus };
  const email = order.email?.trim();
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) return { ok: false, error: "This order has no valid customer email.", status: newStatus };
  const packed = newStatus === "packing";
  const otp = cleanDeliveryOtp(order.deliveryOtp);
  const waybill = customerWaybill(order, awb);
  const title = packed ? "Your order is carefully packed" : "Your order is on the way";
  const body = packed
    ? `Your Glova Cosmetics order <strong>#${htmlEscape(order.id)}</strong> has been carefully packed at our Business Bay, Dubai warehouse and is ready for courier handover. Please keep your Delivery Verification PIN handy for the handover.`
    : `Your Glova Cosmetics order <strong>#${htmlEscape(order.id)}</strong> is on the way to you. Your driver will ask for the 4-digit Delivery Verification PIN below before handing over your package.`;
  // The Glova waybill and the PIN are shown above; the courier AWB is repeated only when it differs.
  const tracking = !packed ? `<div style="margin-top:20px;padding:18px;border-radius:14px;background:#fdf0eb;border:1px solid #dfc1b5"><p style="margin:0 0 8px;color:#6b5a56;font-size:13px">Courier Partner</p><strong style="display:block;font-size:18px;color:#2e1520">${htmlEscape(courier || "Glova delivery partner")}</strong>${awb && awb !== waybill ? `<p style="margin:14px 0 6px;color:#6b5a56;font-size:13px">AWB Tracking Number</p><strong style="display:block;font-size:20px;letter-spacing:1px;color:#9a5d52">${htmlEscape(awb)}</strong>` : ""}</div>` : "";
  const shouldAttachInvoice = newStatus === "out" || order.payment === "card";
  const attachments = shouldAttachInvoice
    ? [{ filename: `Glova-Invoice-#${order.id}.pdf`, content: generateOrderInvoicePdfBase64(order, await getSettings()) }]
    : [];
  const html = `<!doctype html><html><body style="margin:0;background:#fdfaf8;font-family:Arial,sans-serif;color:#2e1520"><div style="max-width:600px;margin:auto;padding:30px 18px"><div style="background:#fff;border:1px solid #e8d8d2;border-radius:22px;padding:32px"><p style="color:#9a5d52;font-size:12px;letter-spacing:3px;text-transform:uppercase">Glova Cosmetics</p><h1 style="font-family:Georgia,serif;font-style:italic;font-weight:400;color:#9a5d52;font-size:30px;margin:12px 0 20px">${title}</h1><p style="font-size:15px;line-height:1.8">Dear ${htmlEscape(order.name || "Glova customer")},</p><p style="font-size:15px;line-height:1.8">${body}</p>${waybillBox(waybill)}${deliveryPinBox(otp)}${tracking}<p style="margin-top:24px;font-size:13px;line-height:1.7;color:#6b5a56">Thank you for choosing authentic Korean beauty with Glova Cosmetics.<br>Business Bay, Dubai, UAE · glova.ae</p></div></div></body></html>`;
  const textLines = [
    title,
    `Order #${order.id}`,
    packed
      ? "Packed at our Business Bay, Dubai warehouse and ready for courier handover."
      : `On the way via ${courier || "our delivery partner"}. AWB: ${awb || "Assigned shortly"}.`,
    `Glova Waybill Number: ${waybill}`,
    ...deliveryPinText(otp, waybill),
  ];
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || process.env.RESEND_FROM || "Glova Cosmetics <orders@glova.ae>",
        to: [email],
        subject: `Glova order #${order.id} — ${packed ? "Packed and ready for courier" : `Shipped via ${courier || "our delivery partner"}`}${otp ? ` · Delivery PIN ${otp}` : ""}`,
        html,
        text: textLines.join("\n"),
        ...(attachments.length ? { attachments } : {}),
      }),
      cache: "no-store",
    });
    return response.ok ? { ok: true, sentAt: new Date().toISOString(), status: newStatus } : { ok: false, error: await resendErrorMessage(response), status: newStatus };
  } catch {
    return { ok: false, error: "The email service could not be reached.", status: newStatus };
  }
}
