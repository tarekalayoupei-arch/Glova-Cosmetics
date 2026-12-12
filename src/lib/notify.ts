import { getSettings } from "./settings";

/**
 * Sends an e-mail to the team through the Resend API with plain fetch.
 * Does nothing, and never throws, when RESEND_API_KEY is not set.
 */
export async function notifyAdmin(subject: string, lines: string[]): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return false;
  try {
    const settings = await getSettings();
    const to = process.env.ADMIN_ALERT_EMAIL?.trim() || settings.contactEmail?.trim();
    if (!to) return false;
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
    return response.ok;
  } catch {
    return false; // An alert problem must never stop an order or an enquiry.
  }
}
