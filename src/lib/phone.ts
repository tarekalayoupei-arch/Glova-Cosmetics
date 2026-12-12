export const digitsOnly = (value: string) => value.replace(/\D/g, "");

/**
 * Reads a phone number out of free text: a labelled part such as
 * "Business Bay · Phone: +971 50 123 4567", or text that is just a number.
 * Returns an empty string when the text holds no usable number.
 */
export function phoneFromText(text: string): string {
  const labelled = /Phone:\s*([^·|;,]+)/i.exec(text)?.[1];
  const candidate = (labelled ?? text ?? "").trim();
  return digitsOnly(candidate).length >= 6 ? candidate : "";
}

/**
 * The number wa.me needs: digits only, starting with the country code.
 * A local UAE mobile such as 055 111 2222 becomes 971551112222; numbers that already
 * carry another country code, for example +82 10 1234 5678, keep their digits.
 * Accepts a plain number or a longer text that contains one (for example an order address).
 */
export function whatsappNumber(value: string): string {
  const found = phoneFromText(value);
  if (!found) return "";
  let digits = digitsOnly(found);
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (!digits) return "";
  if (digits.length === 10 && digits.startsWith("05")) return `971${digits.slice(1)}`;
  if (digits.length === 9 && digits.startsWith("5")) return `971${digits}`;
  return digits;
}
