"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { togglePromoAction } from "./actions";

/** Switch button that pauses or re-activates one promo code and refreshes the list straight away. */
export default function PromoToggle({ code, active }: { code: string; active: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function toggle() {
    startTransition(async () => {
      const data = new FormData();
      data.set("code", code);
      data.set("active", active ? "false" : "true");
      await togglePromoAction(data);
      router.refresh();
    });
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-pressed={active}
      aria-label={`${active ? "Pause" : "Activate"} promo code ${code}`}
      title={active ? "Click to pause this code" : "Click to activate this code"}
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium transition active:scale-95 disabled:opacity-60 ${
        active ? "bg-[#dcefe2] text-[#1d5634] ring-1 ring-[#1d5634]/40 hover:bg-[#f6dcd8] hover:text-[#8a2f25]" : "bg-[#ececec] text-[#5c5c5c] ring-1 ring-[#5c5c5c]/40 hover:bg-[#dcefe2] hover:text-[#1d5634]"
      }`}
    >
      <span className={`relative inline-block h-3.5 w-6 rounded-full ${active ? "bg-[#1d5634]" : "bg-[#9a9a9a]"}`} aria-hidden="true">
        <span className={`absolute top-0.5 h-2.5 w-2.5 rounded-full bg-white transition ${active ? "left-3" : "left-0.5"}`} />
      </span>
      {pending ? "Saving…" : active ? "Active" : "Paused"}
    </button>
  );
}
