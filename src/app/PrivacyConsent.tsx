"use client";

import { useId, useState } from "react";
import { useLang } from "./LanguageProvider";
import { resolvePolicyText } from "@/lib/policy-defaults";

/**
 * Required privacy consent for every form that sends personal details. The box always starts
 * unchecked and the form cannot be submitted until it is ticked. The policy text opens inline,
 * so it also works inside modals and the bag drawer.
 */
export default function PrivacyConsent({ checked, onChange }: { checked: boolean; onChange: (next: boolean) => void }) {
  const { t, lang } = useLang();
  const id = useId();
  const [open, setOpen] = useState(false);
  const policy = resolvePolicyText("", "privacy", lang);

  return (
    <div className="space-y-2">
      <div className="flex items-start gap-2.5 text-xs leading-5">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          required
          className="mt-0.5 h-4 w-4 shrink-0 accent-[#9a5d52]"
        />
        <label htmlFor={id}>{t("privacy.agree")}</label>
        <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="shrink-0 text-[var(--primary)] underline underline-offset-4">
          {t("footer.privacy")}
        </button>
      </div>
      {open && (
        <div className="max-h-48 space-y-3 overflow-y-auto rounded-xl bg-[var(--card)]/60 p-3 text-xs leading-5 text-[var(--dark)]/80">
          {policy.kind === "default"
            ? policy.sections.map((section, index) => (
                <div key={index}>
                  <p className="font-medium text-[var(--dark)]">{section.heading}</p>
                  <p className="mt-0.5 whitespace-pre-line">{section.body}</p>
                </div>
              ))
            : policy.paragraphs.map((paragraph, index) => <p key={index} className="whitespace-pre-line">{paragraph}</p>)}
        </div>
      )}
    </div>
  );
}
