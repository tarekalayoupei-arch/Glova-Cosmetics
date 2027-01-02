"use client";

import { useEffect, useRef, useState } from "react";
import { NAV_TARGETS, navKeysFor } from "@/lib/i18n";
import type { TKey } from "@/lib/i18n";
import { useLang } from "./LanguageProvider";

const WISHLIST_EVENT = "glova:wishlist";

function readWishlistCount(): number {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem("glova_wishlist") || "[]");
    return Array.isArray(saved) ? saved.filter((id) => typeof id === "number").length : 0;
  } catch {
    return 0;
  }
}

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M16 16l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} aria-hidden="true">
      <path
        d="M12 20.3l-1.2-1.1C6.1 15 3 12.2 3 8.8 3 6.6 4.7 5 6.9 5c1.2 0 2.4.6 3.1 1.5L12 8.6l2-2.1C14.7 5.6 15.9 5 17.1 5 19.3 5 21 6.6 21 8.8c0 3.4-3.1 6.2-7.8 10.4L12 20.3z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BagIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 22" fill="none" aria-hidden="true">
      <path d="M3 7h14l1 13H2L3 7ZM7 8V5a3 3 0 1 1 6 0v3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export type SiteHeaderProps = {
  brandName: string;
  logoUrl?: string;
  announcement?: string;
  /** Show the bag button; ordering may be disabled before launch. */
  canOrder?: boolean;
  bagCount?: number;
  onOpenBag?: () => void;
  /** Called by the search icon. Falls back to scrolling to the catalog. */
  onSearch?: () => void;
  /** Called by the wishlist icon. Falls back to scrolling to the catalog. */
  onSaved?: () => void;
  savedActive?: boolean;
  /** Hide the catalogue links, e.g. on the admin-facing product pages. */
  compact?: boolean;
  arabicEnabled?: boolean;
  /** Admin switch "Show Wholesale Page in Navigation" (Enable & Disable). Defaults to shown. */
  showWholesaleNav?: boolean;
};

export default function SiteHeader({
  brandName,
  logoUrl,
  announcement,
  canOrder = false,
  bagCount = 0,
  onOpenBag,
  onSearch,
  onSaved,
  savedActive = false,
  compact = false,
  arabicEnabled = true,
  showWholesaleNav = true,
}: SiteHeaderProps) {
  const { t, toggle, lang } = useLang();
  /** Wholesale disappears from the menus when the admin switch is off; /wholesale stays reachable. */
  const navKeys = navKeysFor(showWholesaleNav);
  const [savedCount, setSavedCount] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);

  // The wishlist lives in localStorage, shared by the storefront and product pages.
  useEffect(() => {
    const refresh = () => setSavedCount(readWishlistCount());
    refresh();
    window.addEventListener(WISHLIST_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(WISHLIST_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = requestAnimationFrame(() =>
      drawerRef.current?.querySelector<HTMLElement>("a, button")?.focus()
    );
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setDrawerOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = drawerRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled])'
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus();
    };
  }, [drawerOpen]);

  // Close the drawer when the language changes or the desktop navigation appears.
  useEffect(() => {
    setDrawerOpen(false);
  }, [lang]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 768px)");
    const closeOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setDrawerOpen(false);
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  const goSaved = () => {
    setDrawerOpen(false);
    if (onSaved) onSaved();
    else window.location.assign(NAV_TARGETS["action.saved"]);
  };
  const goSearch = () => {
    setDrawerOpen(false);
    if (onSearch) onSearch();
    else window.location.assign(NAV_TARGETS["action.search"]);
  };

  const badgeClass =
    "absolute -top-1 -end-1 min-w-[18px] rounded-full bg-[var(--primary)] px-1 text-[10px] font-semibold leading-[18px] text-white";

  const iconButtonClass =
    "relative flex h-10 w-10 items-center justify-center rounded-full text-[var(--dark)] transition hover:bg-[var(--card)] hover:text-[var(--primary)]";

  return (
    <>
      {announcement && (
        <div
          className="px-5 py-2.5 text-center text-[9px] font-medium uppercase leading-relaxed tracking-[0.22em] sm:text-[10px]"
          style={{
            background: `linear-gradient(90deg, var(--primary) 0%, var(--line) 50%, var(--primary) 100%)`,
            opacity: 0.95,
          }}
        >
          {announcement}
        </div>
      )}

      <header className="sticky top-0 z-50 border-b border-[#dfc1b5] bg-[var(--bg)]/80 backdrop-blur-md">
        <div className="mx-auto grid max-w-7xl grid-cols-[1fr_auto] items-center gap-3 px-5 py-3 sm:px-6 md:grid-cols-[1fr_auto_1fr] lg:gap-6">
          {/* Start: logo */}
          <a
            href="/"
            aria-label={`${brandName} — ${t("action.home")}`}
            className="flex items-center justify-start py-1"
          >
            {logoUrl ? (
              <span className="brand-logo-plate -m-2 inline-block rounded-2xl p-2">
                <img src={logoUrl} alt={brandName} width={146} height={68} className="h-12 w-auto max-w-[9.5rem] object-contain sm:h-14" />
              </span>
            ) : (
              <span className="font-serif text-xl italic text-[var(--primary)] sm:text-2xl">{brandName}</span>
            )}
          </a>

          {/* Center: main navigation */}
          {!compact && (
            <nav aria-label={t("nav.main")} className="hidden justify-center md:flex">
              <ul className="flex items-center gap-3 text-xs lg:gap-6 lg:text-[13px] xl:gap-8">
                {navKeys.map((key) => (
                  <li key={key}>
                    <a
                      href={NAV_TARGETS[key]}
                      className="relative whitespace-nowrap py-2 text-[var(--dark)] transition hover:text-[var(--primary)] after:absolute after:inset-x-0 after:-bottom-0.5 after:h-px after:origin-center after:scale-x-0 after:bg-[var(--primary)] after:transition-transform hover:after:scale-x-100"
                    >
                      {t(key as TKey)}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          {compact && <span aria-hidden="true" className="hidden md:block" />}

          {/* End: search, saved, bag, language, menu */}
          <div className="flex items-center justify-end gap-1 sm:gap-1.5 md:gap-1 lg:gap-1.5">
            <button type="button" onClick={goSearch} aria-label={t("action.search")} title={t("action.search")} className={`${iconButtonClass} hidden sm:flex`}>
              <SearchIcon />
            </button>

            <button
              type="button"
              onClick={goSaved}
              aria-label={`${t("action.saved")} (${savedCount})`}
              title={t("saved.count")}
              aria-pressed={savedActive}
              className={`${iconButtonClass} ${savedActive ? "text-[var(--primary)]" : ""}`}
            >
              <HeartIcon filled={savedActive || savedCount > 0} />
              {savedCount > 0 && <span className={badgeClass}>{savedCount}</span>}
            </button>

            {canOrder && (
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onOpenBag?.();
                }}
                aria-label={`${t("action.bag")} (${bagCount})`}
                className={`${iconButtonClass} hidden md:flex`}
              >
                <BagIcon />
                {bagCount > 0 && <span className={badgeClass}>{bagCount}</span>}
              </button>
            )}

            <button
              type="button"
              onClick={toggle}
              hidden={!arabicEnabled}
              aria-label={t("lang.aria")}
              className="ms-1 rounded-full border border-[var(--primary)] px-3 py-1.5 text-xs font-medium text-[var(--primary)] transition hover:bg-[var(--primary)] hover:text-white sm:px-4 md:ms-0 md:px-3 lg:ms-1 lg:px-4"
              lang={lang === "en" ? "ar" : "en"}
            >
              {t("lang.switch")}
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={t("action.menu")}
              aria-expanded={drawerOpen}
              aria-controls="mobile-drawer"
              className={`${iconButtonClass} md:hidden`}
            >
              <MenuIcon />
            </button>
          </div>
        </div>
      </header>

      {/* Slide-out drawer, mirrored automatically in RTL */}
      <div
        className={`fixed inset-0 z-[60] transition-opacity duration-300 md:hidden ${
          drawerOpen ? "opacity-100" : "pointer-events-none invisible opacity-0"
        }`}
        aria-hidden={!drawerOpen}
      >
        <div className="absolute inset-0 bg-black/45" onClick={() => setDrawerOpen(false)} />
        <div
          id="mobile-drawer"
          ref={drawerRef}
          role="dialog"
          aria-modal="true"
          aria-label={t("drawer.title")}
          className="drawer-panel absolute top-0 flex h-dvh w-[86%] max-w-sm flex-col bg-[var(--bg)] shadow-2xl"
          data-open={drawerOpen}
        >
          <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-4">
            {logoUrl ? (
              <span className="brand-logo-plate -m-2 inline-block rounded-2xl p-2">
                <img src={logoUrl} alt={brandName} width={120} height={56} className="h-10 w-auto object-contain" />
              </span>
            ) : (
              <span className="font-serif text-lg italic text-[var(--primary)]">{brandName}</span>
            )}
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label={t("action.close")}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--line)] text-xl leading-none"
            >
              ×
            </button>
          </div>

          <nav aria-label={t("nav.mobile")} className="flex-1 overflow-y-auto px-5 py-4">
            <ul className="space-y-1">
              {!compact &&
                navKeys.map((key) => (
                  <li key={key}>
                    <a
                      href={NAV_TARGETS[key]}
                      onClick={() => setDrawerOpen(false)}
                      className="block rounded-xl px-4 py-3.5 text-sm transition hover:bg-[var(--card)] hover:text-[var(--primary)]"
                    >
                      {t(key as TKey)}
                    </a>
                  </li>
                ))}
              <li>
                <button
                  type="button"
                  onClick={goSearch}
                  className="flex w-full items-center gap-3 rounded-xl px-4 py-3.5 text-sm transition hover:bg-[var(--card)] hover:text-[var(--primary)] sm:hidden"
                >
                  <SearchIcon />
                  {t("action.search")}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={goSaved}
                  className="flex w-full items-center gap-3 rounded-xl px-4 py-3.5 text-sm transition hover:bg-[var(--card)] hover:text-[var(--primary)]"
                >
                  <HeartIcon filled={savedCount > 0} />
                  {t("action.saved")}
                  <span className="ms-auto rounded-full bg-[var(--card)] px-2.5 py-0.5 text-xs">{savedCount}</span>
                </button>
              </li>
              {canOrder && (
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onOpenBag?.();
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-4 py-3.5 text-sm transition hover:bg-[var(--card)] hover:text-[var(--primary)] md:hidden"
                  >
                    <BagIcon />
                    {t("action.bag")}
                    <span className="ms-auto rounded-full bg-[var(--card)] px-2.5 py-0.5 text-xs">{bagCount}</span>
                  </button>
                </li>
              )}
            </ul>
          </nav>

          <div className="border-t border-[var(--line)] px-5 py-4">
            <button
              type="button"
              onClick={toggle}
              hidden={!arabicEnabled}
              className="w-full rounded-full bg-[var(--dark)] px-6 py-3 text-sm text-white transition hover:opacity-90"
              lang={lang === "en" ? "ar" : "en"}
            >
              {t("lang.switch")}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

export { WISHLIST_EVENT };
