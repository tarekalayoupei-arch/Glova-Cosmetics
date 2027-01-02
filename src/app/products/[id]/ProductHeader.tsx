"use client";

import { useEffect, useState } from "react";
import SiteHeader from "@/app/SiteHeader";

/** Fired whenever a product page changes the bag, so the header count updates at once. */
export const BAG_EVENT = "glova:bag";

function readBagCount(): number {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem("glova_cart") || "{}");
    if (saved && typeof saved === "object" && !Array.isArray(saved)) {
      return Object.values(saved).reduce((sum, qty) => (typeof qty === "number" && qty > 0 ? sum + Math.min(99, qty) : sum), 0);
    }
  } catch {
    /* Storage may be unavailable. */
  }
  return 0;
}

/**
 * Header of the product page. The bag itself lives on the homepage, so the bag
 * button opens it there; the count is read from the shared "glova_cart" storage.
 */
export default function ProductHeader({
  brandName,
  logoUrl,
  announcement,
  orderingActive,
  arabicEnabled = true,
  showWholesaleNav = true,
}: {
  brandName: string;
  logoUrl?: string;
  announcement?: string;
  orderingActive: boolean;
  arabicEnabled?: boolean;
  /** Admin switch "Show Wholesale Page in Navigation". */
  showWholesaleNav?: boolean;
}) {
  const [bagCount, setBagCount] = useState(0);

  useEffect(() => {
    const refresh = () => setBagCount(readBagCount());
    refresh();
    window.addEventListener(BAG_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(BAG_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  return (
    <SiteHeader
      brandName={brandName}
      logoUrl={logoUrl}
      announcement={announcement}
      canOrder={orderingActive}
      arabicEnabled={arabicEnabled}
      showWholesaleNav={showWholesaleNav}
      bagCount={bagCount}
      onOpenBag={() => window.location.assign("/#bag")}
    />
  );
}
