import { getSettings, type SiteSettings } from "./settings";

export type AlertKind = "order" | "wholesale" | "brand_supply" | "contact";
export type AlertResult = { ok: boolean; reason?: "disabled" | "no_key" | "no_recipient" | "failed" };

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

async function deliver(to: string, subject: string, lines: string[]): Promise<AlertResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return { ok: false, reason: "no_key" };
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.RESEND_FROM?.trim() || "Glova Cosmetics <onboarding@resend.dev>",
        to: [to],
        subject,
        text: lines.filter(Boolean).join("\n"),
      }),
      cache: "no-store",
    });
    return response.ok ? { ok: true } : { ok: false, reason: "failed" };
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
    : { ok: false, message: "The e-mail service did not accept the test. Check RESEND_API_KEY and the sender address in Resend." };
}
