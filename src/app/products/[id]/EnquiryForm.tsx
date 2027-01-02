"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import type { Product } from "@/lib/products";
import { productRef } from "@/lib/product-details";
import { useLang } from "@/app/LanguageProvider";
import PrivacyConsent from "@/app/PrivacyConsent";

/** Product or wholesale enquiry, shown inside a modal on the product page. */
export default function EnquiryForm({ product, type = "product" }: { product: Product; type?: "product" | "wholesale" }) {
  const { t } = useLang();
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false);
  const wholesale = type === "wholesale";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !agree) return;
    // Capture the form now: event.currentTarget is cleared once the handler awaits.
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"),
          email: form.get("email"),
          phone: form.get("phone") || "",
          type,
          productId: product.id,
          subject: `${wholesale ? "Wholesale enquiry" : "Product enquiry"}: ${product.brand} ${product.name} (${productRef(product.id)})`,
          message: form.get("message"),
        }),
      });
      if (response.ok) {
        formEl.reset();
        setAgree(false);
        setStatus({ ok: true, text: t("enquiry.thanks") });
      } else {
        setStatus({ ok: false, text: t("enquiry.error") });
      }
    } catch {
      setStatus({ ok: false, text: t("enquiry.offline") });
    } finally {
      setBusy(false);
    }
  }

  const field = "mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm outline-none focus:border-[var(--primary)]";

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-sm leading-6 text-[var(--dark)]/75">{wholesale ? t("enquiry.introWholesale") : t("enquiry.introProduct")}</p>
      <p className="rounded-xl bg-white px-4 py-3 text-xs">
        <span className="font-medium">{product.brand}</span> · {product.name} <span className="text-[var(--dark)]/55" dir="ltr">({productRef(product.id)})</span>
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs">
          {t("enquiry.name")}
          <input name="name" required maxLength={120} autoComplete="name" className={field} />
        </label>
        <label className="block text-xs">
          {t("enquiry.email")}
          <input name="email" type="email" required maxLength={254} autoComplete="email" className={field} dir="ltr" />
        </label>
      </div>
      <label className="block text-xs">
        {t("enquiry.phone")}
        <input name="phone" type="tel" maxLength={60} autoComplete="tel" className={field} dir="ltr" />
      </label>
      <label className="block text-xs">
        {t("enquiry.message")}
        <textarea
          name="message"
          required
          maxLength={4000}
          rows={4}
          placeholder={wholesale ? t("enquiry.placeholderWholesale") : t("enquiry.placeholderProduct")}
          className={field}
        />
      </label>
      <PrivacyConsent checked={agree} onChange={setAgree} />
      <button type="submit" disabled={busy} className="w-full rounded-full bg-[var(--dark)] px-6 py-3 text-sm text-white transition hover:opacity-90 disabled:opacity-60">
        {busy ? t("enquiry.sending") : t("enquiry.send")}
      </button>
      {status && (
        <p role="status" className={`text-xs ${status.ok ? "text-[var(--primary)]" : "text-rose-700"}`}>
          {status.text}
        </p>
      )}
    </form>
  );
}

