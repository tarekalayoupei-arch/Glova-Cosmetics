export const digitsOnly = (value: string) => value.replace(/\D/g, "");

/**
 * The number wa.me needs: digits only, starting with the country code.
 * A local UAE mobile such as 055 111 2222 becomes 971551112222; numbers that already
 * carry another country code, for example +82 10 1234 5678, keep their digits.
 */
export function whatsappNumber(value: string): string {
  let digits = digitsOnly(value);
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (!digits) return "";
  if (digits.length === 10 && digits.startsWith("05")) return `971${digits.slice(1)}`;
  if (digits.length === 9 && digits.startsWith("5")) return `971${digits}`;
  return digits;
}
