"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";

const INTERVAL = 5500;

type HeroLabels = { carousel: string; prev: string; next: string; show: string };

function Chevron({ direction }: { direction: "prev" | "next" }) {
  // Points "backwards" for prev; flips automatically in RTL.
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="rtl:-scale-x-100">
      <path
        d={direction === "prev" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function HeroSlider({
  images,
  alt,
  labels,
  children,
}: {
  images: string[];
  alt: string;
  labels: HeroLabels;
  /** Content overlaid on the images (headline, buttons…). */
  children?: ReactNode;
}) {
  const slides = images.filter(Boolean);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (slides.length < 2 || paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setActive((i) => (i + 1) % slides.length), INTERVAL);
    return () => window.clearInterval(timer);
  }, [slides.length, paused]);

  if (!slides.length) return null;
  const go = (i: number) => setActive((i + slides.length) % slides.length);

  const controlButton =
    "flex h-8 w-8 items-center justify-center rounded-full border border-white/45 bg-[#2e1520]/35 text-white backdrop-blur-sm transition hover:bg-white hover:text-[#2e1520]";

  return (
    <div
      className="relative h-[230px] w-full overflow-hidden bg-[#2e1520] sm:h-[300px] md:h-[365px]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      aria-roledescription="carousel"
      aria-label={labels.carousel}
    >
      {slides.map((src, i) => (
        <img
          key={`${src}-${i}`}
          src={src}
          alt={i === active ? `${alt} — ${i + 1} / ${slides.length}` : ""}
          aria-hidden={i !== active}
          fetchPriority={i === 0 ? "high" : "low"}
          loading={i === 0 ? "eager" : "lazy"}
          decoding="async"
          className={`hero-slide absolute inset-0 z-0 h-full w-full object-cover object-[center_30%] transition-opacity duration-[1400ms] ease-in-out ${
            i === active ? "hero-slide-active opacity-100" : "opacity-0"
          }`}
        />
      ))}

      {/* Scrim: bottom-up on mobile; from the inline-start edge on desktop, mirrored for Arabic. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 bg-linear-to-t from-[#2e1520]/75 via-[#2e1520]/35 to-transparent md:from-[#2e1520]/70 md:ltr:bg-linear-to-r md:rtl:bg-linear-to-l"
      />

      {children && <div className="absolute inset-0 z-20">{children}</div>}

      {slides.length > 1 && (
        <div className="absolute inset-x-0 bottom-3 z-30 flex items-center justify-center gap-3">
          <button type="button" onClick={() => go(active - 1)} aria-label={labels.prev} className={controlButton}>
            <Chevron direction="prev" />
          </button>
          <div className="flex items-center gap-2">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => go(i)}
                aria-label={`${labels.show} ${i + 1}`}
                aria-current={i === active ? "true" : undefined}
                className={`h-2 rounded-full transition-all duration-500 ${
                  i === active ? "w-7 bg-white" : "w-2 bg-white/55 hover:bg-white"
                }`}
              />
            ))}
          </div>
          <button type="button" onClick={() => go(active + 1)} aria-label={labels.next} className={controlButton}>
            <Chevron direction="next" />
          </button>
        </div>
      )}
    </div>
  );
}
