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
type CustomerOrder = InvoiceOrder & { name?: string | null };
const htmlEscape = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] || char);

/** Sends the customer-facing packed/shipped HTML update directly to the order email. */
export async function notifyCustomerOrderStatus(order: CustomerOrder, newStatus: CustomerOrderStatus, courier = "", awb = ""): Promise<CustomerNotifyResult> {
  if (newStatus !== "packing" && newStatus !== "out") return { ok: false, error: "Unsupported customer status.", status: newStatus };
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return { ok: false, error: "RESEND_API_KEY is not configured.", status: newStatus };
  const email = order.email?.trim();
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) return { ok: false, error: "This order has no valid customer email.", status: newStatus };
  const packed = newStatus === "packing";
  const title = packed ? "Your order is carefully packed" : "Your order is on the way";
  const body = packed
    ? `Your Glova Cosmetics order <strong>#${htmlEscape(order.id)}</strong> has been carefully packed at our Business Bay, Dubai warehouse and is ready for courier handover.`
    : `Your Glova Cosmetics order <strong>#${htmlEscape(order.id)}</strong> is on the way to you.`;
  const tracking = !packed ? `<div style="margin-top:20px;padding:18px;border-radius:14px;background:#fdf0eb;border:1px solid #dfc1b5"><p style="margin:0 0 8px;color:#6b5a56;font-size:13px">Courier Partner</p><strong style="display:block;font-size:18px;color:#2e1520">${htmlEscape(courier || "Glova delivery partner")}</strong><p style="margin:14px 0 6px;color:#6b5a56;font-size:13px">AWB Tracking Number</p><strong style="display:block;font-size:20px;letter-spacing:1px;color:#9a5d52">${htmlEscape(awb || "Assigned shortly")}</strong></div>` : "";
  const shouldAttachInvoice = newStatus === "out" || order.payment === "card";
  const attachments = shouldAttachInvoice
    ? [{ filename: `Glova-Invoice-#${order.id}.pdf`, content: generateOrderInvoicePdfBase64(order, await getSettings()) }]
    : [];
  const html = `<!doctype html><html><body style="margin:0;background:#fdfaf8;font-family:Arial,sans-serif;color:#2e1520"><div style="max-width:600px;margin:auto;padding:30px 18px"><div style="background:#fff;border:1px solid #e8d8d2;border-radius:22px;padding:32px"><p style="color:#9a5d52;font-size:12px;letter-spacing:3px;text-transform:uppercase">Glova Cosmetics</p><h1 style="font-family:Georgia,serif;font-style:italic;font-weight:400;color:#9a5d52;font-size:30px;margin:12px 0 20px">${title}</h1><p style="font-size:15px;line-height:1.8">Dear ${htmlEscape(order.name || "Glova customer")},</p><p style="font-size:15px;line-height:1.8">${body}</p>${tracking}<p style="margin-top:24px;font-size:13px;line-height:1.7;color:#6b5a56">Thank you for choosing authentic Korean beauty with Glova Cosmetics.<br>Business Bay, Dubai, UAE · glova.ae</p></div></div></body></html>`;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || process.env.RESEND_FROM || "Glova Cosmetics <orders@glova.ae>",
        to: [email],
        subject: `Glova order #${order.id} — ${packed ? "Packed and ready for courier" : `Shipped via ${courier || "our delivery partner"}`}`,
        html,
        text: `${title}\nOrder #${order.id}\n${packed ? "Packed at our Business Bay, Dubai warehouse and ready for courier handover." : `On the way via ${courier || "our delivery partner"}. AWB: ${awb || "Assigned shortly"}`}`,
        ...(attachments.length ? { attachments } : {}),
      }),
      cache: "no-store",
    });
    return response.ok ? { ok: true, sentAt: new Date().toISOString(), status: newStatus } : { ok: false, error: await resendErrorMessage(response), status: newStatus };
  } catch {
    return { ok: false, error: "The email service could not be reached.", status: newStatus };
  }
}
