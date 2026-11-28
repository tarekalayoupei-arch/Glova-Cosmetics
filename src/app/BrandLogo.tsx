"use client";

import { useState } from "react";
import { brandLogoUrl } from "@/lib/brands";

/**
 * Shows a brand's logo inside its card, with a smooth cross-fade to the brand
 * name when the image is missing or fails to load. The name is rendered first,
 * so a card is never blank while a logo is being fetched.
 */
export default function BrandLogo({ brand, className = "" }: { brand: string; className?: string }) {
  const src = brandLogoUrl(brand);
  const [status, setStatus] = useState<"idle" | "loaded" | "failed">("idle");
  const showLogo = Boolean(src) && status === "loaded";

  return (
    // Fixed size for every card, so the whole grid stays uniform.
    <span className={`relative flex h-16 w-full max-w-[170px] items-center justify-center sm:h-20 ${className}`}>
      {/* Always present: visible until a logo loads, and the only content if it never does. */}
      <span
        className={`max-w-full text-center text-sm font-semibold leading-tight tracking-wide transition-opacity duration-300 sm:text-base ${
          showLogo ? "opacity-0" : "opacity-100"
        }`}
      >
        {brand}
      </span>
      {src && status !== "failed" && (
        <img
          src={src}
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus("failed")}
          className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-300 ${
            showLogo ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </span>
  );
}
