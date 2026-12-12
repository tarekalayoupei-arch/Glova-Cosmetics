"use client";

import { useState, useTransition } from "react";
import { sendTestEmail } from "./actions";

/** Sends a sample alert to the saved recipient and shows the result next to the button. */
export default function TestEmailButton({ savedRecipient }: { savedRecipient: string }) {
  const [result, setResult] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const outcome = await sendTestEmail();
            setResult(outcome.message);
          })
        }
        className="rounded-full border border-[#9a5d52] bg-white px-4 py-2 text-xs font-medium text-[#9a5d52] transition hover:bg-[#9a5d52] hover:text-white disabled:opacity-60"
      >
        {pending ? "Sending…" : "Send test email"}
      </button>
      <span className="text-xs text-[#6b5a56]">Goes to the saved recipient{savedRecipient ? `: ${savedRecipient}` : ""}.</span>
      {result && (
        <p role="status" className="w-full rounded-lg bg-white px-3 py-2 text-xs text-[#2e1520]">
          {result}
        </p>
      )}
    </div>
  );
}
