import type { Promo } from "./operations";

export type Quote = { subtotal: number; discount: number; shipping: number; total: number; promo?: Promo; freeShippingFrom: number };
export type ShippingRules = { freeShippingThreshold: number; shippingFee: number };

/** The delivery rules are saved as AED text in the admin; here they become integer fils. */
export function shippingSettings(values: { freeShippingThreshold: string; shippingFee: string }): ShippingRules {
  const aed = (text: string, fallback: number) => {
    const cleaned = String(text ?? "").replace(/,/g, "").trim();
    const amount = Number(cleaned);
    return cleaned && Number.isFinite(amount) && amount >= 0 ? amount : fallback;
  };
  return {
    freeShippingThreshold: Math.round(aed(values.freeShippingThreshold, 200) * 100),
    shippingFee: Math.round(aed(values.shippingFee, 20) * 100),
  };
}

/** One calculation for the bag, the cash order route and the Stripe route, so the customer always pays the total shown. */
export function quoteOrder(lines: { price: number; qty: number }[], promos: Promo[], code: string, rules: ShippingRules): Quote {
  const subtotal = lines.reduce((sum, line) => sum + line.price * line.qty, 0);
  const wanted = code.trim().toLowerCase();
  const promo = wanted ? promos.find((item) => item.active && item.code.toLowerCase() === wanted && subtotal >= item.minOrder) : undefined;
  const discount = promo ? (promo.type === "percent" ? Math.round((subtotal * promo.value) / 100) : Math.min(promo.value, subtotal)) : 0;
  const merchandise = subtotal - discount;
  const shipping = merchandise === 0 || merchandise >= rules.freeShippingThreshold ? 0 : rules.shippingFee;
  return { subtotal, discount, shipping, total: merchandise + shipping, promo, freeShippingFrom: rules.freeShippingThreshold };
}
