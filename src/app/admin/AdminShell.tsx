"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { AdminRole } from "@/lib/team";
import { getActiveLowStockCount, logout } from "./actions";

export type SearchItem = { type: "Order" | "Product" | "Customer" | "Lead"; label: string; hint: string; href: string };
export type Tab = "overview" | "orders" | "crm" | "products" | "reviews" | "warehouse" | "wholesale" | "promotions" | "subscribers" | "team" | "settings";

const NAV: { id: Tab; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "M3 12l9-8 9 8v8a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" },
  { id: "orders", label: "Orders", icon: "M4 8h16v12H4zM4 8l2-4h12l2 4M10 12h4" },
  { id: "crm", label: "CRM & Leads", icon: "M12 11a3.5 3.5 0 1 0-3.5-3.5A3.5 3.5 0 0 0 12 11zm-7 9a7 7 0 0 1 14 0" },
  { id: "products", label: "Products", icon: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12v9M4 7.5l8 4.5 8-4.5" },
  { id: "reviews", label: "Reviews", icon: "M12 2.9l2.85 5.8 6.4.93-4.63 4.52 1.09 6.37L12 17.52l-5.71 3 1.09-6.37L2.75 9.63l6.4-.93z" },
  { id: "warehouse", label: "Warehouse Inventory", icon: "M3 9h18v11H3zM7 9V5h10v4M7 13h4M7 16h7" },
  { id: "wholesale", label: "Wholesale Catalog", icon: "M4 6h16M4 12h16M4 18h10M17 16l3 3-3 3" },
  { id: "team", label: "Team & Audit", icon: "M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8M17 11h5M19 8v6" },
  { id: "promotions", label: "Promotions", icon: "M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2 8 12.7 4 8.8 9.5 8z" },
  { id: "subscribers", label: "Subscribers", icon: "M3 6h18v12H3zM3 7l9 6 9-6" },
  { id: "settings", label: "System Settings", icon: "M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6" },
];

const MOBILE_BOTTOM_NAV: { id: Tab; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "M3 12l9-8 9 8v8a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" },
  { id: "orders", label: "Orders", icon: "M4 8h16v12H4zM4 8l2-4h12l2 4M10 12h4" },
  { id: "warehouse", label: "Warehouse", icon: "M3 9h18v11H3zM7 9V5h10v4M7 13h4M7 16h7" },
  { id: "products", label: "Products", icon: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12v9M4 7.5l8 4.5 8-4.5" },
];

const BADGE: Record<SearchItem["type"], string> = { Order: "bg-[#9a5d52]", Product: "bg-[#5b6b7a]", Customer: "bg-[#2f6b4a]", Lead: "bg-[#8a6d1f]" };

const ROLE_LABEL: Record<string, string> = { super: "Super Admin", warehouse: "Warehouse", b2b: "B2B Sales", guest: "Guest" };

const isDesktopViewport = () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;

export default function AdminShell({ brandName: _brandName, tab, badges, index, children, actor, lowStockAlert = true }: { brandName: string; tab: string; badges: { orders: number; leads: number; stock: number; reviews: number }; index: SearchItem[]; children: ReactNode; actor: { name: string; role: AdminRole }; lowStockAlert?: boolean }) {
  const [open, setOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [desktopHoverOpen, setDesktopHoverOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [term, setTerm] = useState("");
  /**
   * SPEED: only the active tab panel is mounted. `panelKey` forces React to throw the previous panel's
   * whole subtree (and every heavy table row / form inside it) away on tab switch instead of keeping it
   * mounted-but-hidden, so switching tabs, typing and inline editing stay fast as the catalog and order
   * history grow.
   */
  const [mountedTab, setMountedTab] = useState(tab);
  const [activeStockBadge, setActiveStockBadge] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  /**
   * Guest preview role — drives the "Guest Preview · Glova Operations Portal" pill and guarantees that
   * no cost price, stock valuation, profit/margin or UAE 5% VAT liability figure is ever rendered.
   */
  const isGuest = (actor?.role ?? "").toLowerCase() === "guest";

  useEffect(() => {
    let mounted = true;
    const refreshActiveCount = () => {
      getActiveLowStockCount()
        .then((res) => {
          if (mounted) setActiveStockBadge(res.count);
        })
        .catch(() => { /* Keep server-rendered badge if sync check fails. */ });
    };
    refreshActiveCount();

    const onBadgeUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ count?: number }>).detail;
      if (typeof detail?.count === "number") {
        setActiveStockBadge(detail.count);
      } else {
        refreshActiveCount();
      }
    };
    window.addEventListener("glova:stock-badge", onBadgeUpdate);
    return () => {
      mounted = false;
      window.removeEventListener("glova:stock-badge", onBadgeUpdate);
    };
  }, [tab, badges.stock]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const saved = localStorage.getItem("glova_admin_sidebar_pinned") === "true";
        setPinned(saved);
      } catch { /* Sidebar remains unpinned when storage is unavailable. */ }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  function toggleSidebar() {
    window.clearTimeout(hoverTimer.current);
    if (!isDesktopViewport()) {
      setMobileDrawerOpen((current) => !current);
      return;
    }
    const next = !pinned;
    setPinned(next);
    setDesktopHoverOpen(false);
    try { localStorage.setItem("glova_admin_sidebar_pinned", String(next)); } catch { /* Optional preference. */ }
  }

  function hoverOpen() {
    if (!isDesktopViewport() || pinned) return;
    window.clearTimeout(hoverTimer.current);
    setDesktopHoverOpen(true);
  }

  function keepSidebarHovered() {
    if (!isDesktopViewport() || pinned || !desktopHoverOpen) return;
    window.clearTimeout(hoverTimer.current);
  }

  function hoverClose() {
    if (!isDesktopViewport() || pinned) return;
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setDesktopHoverOpen(false), 180);
  }

  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);

  // Alt+Shift+S (or "/") opens the global search. Esc closes open search or mobile drawer.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = !!target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable);
      if (event.altKey && event.shiftKey && (event.key.toLowerCase() === "s" || event.code === "KeyS")) {
        event.preventDefault();
        setOpen((value) => {
          if (!value) setTerm("");
          return !value;
        });
      } else if (event.key === "/" && !typing) {
        event.preventDefault();
        setTerm("");
        setOpen(true);
      } else if (event.key === "Escape") {
        setOpen(false);
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  if (mountedTab !== tab) setMountedTab(tab);

  const allowedTabs = useMemo(
    () => NAV.filter((item) =>
      actor.role === "super"
        ? true
        : actor.role === "guest"
          ? item.id !== "team"
          : actor.role === "warehouse"
            ? ["orders", "products", "warehouse"].includes(item.id)
            : ["crm", "subscribers", "products", "wholesale", "reviews"].includes(item.id),
    ),
    [actor.role],
  );
  const allowedTypes = useMemo(
    () => (actor.role === "super" || actor.role === "guest" ? ["Order", "Product", "Customer", "Lead"] : actor.role === "warehouse" ? ["Order", "Product"] : ["Customer", "Lead", "Product"]),
    [actor.role],
  );
  const filteredIndex = useMemo(() => index.filter((item) => allowedTypes.includes(item.type)), [index, allowedTypes]);
  // Deferred term: keystrokes paint instantly while the (potentially huge) index filter runs at lower priority.
  const deferredTerm = useDeferredValue(term);
  const results = useMemo(() => {
    const wanted = deferredTerm.trim().toLowerCase();
    const list = wanted ? filteredIndex.filter((item) => `${item.label} ${item.hint}`.toLowerCase().includes(wanted)) : filteredIndex.slice(0, 8);
    return list.slice(0, 12);
  }, [filteredIndex, deferredTerm]);

  const effectiveStockBadge = activeStockBadge ?? badges.stock;
  const counters: Partial<Record<Tab, number>> = { orders: badges.orders, crm: badges.leads, products: effectiveStockBadge, reviews: badges.reviews };

  const mobileStateClass = mobileDrawerOpen
    ? "visible translate-x-0 shadow-2xl"
    : "pointer-events-none invisible -translate-x-full";
  const desktopStateClass = pinned
    ? "lg:pointer-events-auto lg:visible lg:sticky lg:top-0 lg:z-auto lg:h-dvh lg:w-auto lg:translate-x-0 lg:shadow-none"
    : desktopHoverOpen
      ? "lg:pointer-events-auto lg:visible lg:w-48 lg:translate-x-0 lg:shadow-xl"
      : "lg:pointer-events-none lg:invisible lg:w-48 lg:-translate-x-full lg:shadow-none";

  return (
    <div className={`min-h-screen bg-[#f7f1ee] text-[#2e1520] ${pinned ? "lg:grid lg:grid-cols-[192px_minmax(0,1fr)]" : ""}`} style={{ "--cell": "0.8rem" } as CSSProperties}>
      {/* Mobile Dim Backdrop (< lg) */}
      {mobileDrawerOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileDrawerOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] transition-opacity lg:hidden"
        />
      )}

      {/* Slide-Over Sidebar Drawer on Mobile (w-72) · Pinned / Hover Sidebar on Desktop (lg:) */}
      <aside
        onMouseEnter={keepSidebarHovered}
        onMouseLeave={hoverClose}
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-[#e8d8d2] bg-[#fdfaf8] text-[#2e1520] transition-transform duration-300 ${mobileStateClass} ${desktopStateClass}`}
      >
        <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-4 lg:px-3">
          <div>
            <p className="font-serif text-xl italic text-[#2e1520]">Glova Control</p>
            <p className="text-[11px] text-[#6b5a56] lg:hidden">
              {actor.name} · {ROLE_LABEL[actor.role]}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(false)}
            aria-label="Close navigation menu"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#dfc1b5] bg-white text-lg leading-none text-[#2e1520] lg:hidden"
          >
            ×
          </button>
        </div>

        <nav aria-label="Admin sections" className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-4 lg:py-5">
          {allowedTabs.map((item) => {
            const active = tab === item.id;
            const count = counters[item.id];
            // The Reviews tab always renders its live review count (including 0), so the sidebar badge
            // reads as a real, updating metric instead of a hidden control.
            const showCount = count !== undefined && (count > 0 || item.id === "reviews");
            return (
              <a
                key={item.id}
                href={`/admin?tab=${item.id}`}
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  setMobileDrawerOpen(false);
                  if (!pinned) setDesktopHoverOpen(false);
                }}
                className={`flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm transition lg:justify-start lg:py-1.5 lg:text-xs ${
                  active
                    ? "border-s-2 border-[#9a5d52] bg-[#fdf0eb] font-semibold text-[#9a5d52]"
                    : "text-[#6b5a56] hover:bg-[#fdf0eb] hover:text-[#9a5d52]"
                }`}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={item.icon} />
                </svg>
                <span className="flex-1">{item.label}</span>
                {showCount && <span className="rounded-full bg-[#e3b3a8] px-2 py-0.5 text-[11px] font-semibold leading-4 text-[#2e1520]">{count}</span>}
              </a>
            );
          })}
        </nav>

        <div className="mt-auto flex items-center justify-between gap-2 border-t border-[#f1e4df] px-4 py-3.5 text-xs lg:border-t-0 lg:px-3 lg:pb-4 lg:pt-3">
          <a href="/" target="_blank" rel="noreferrer" className="text-[#9a5d52] underline underline-offset-4">View site ↗</a>
          <form action={logout}><button className="text-[#9a5d52] underline underline-offset-4">Logout</button></form>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex items-center gap-2.5 border-b border-[#dfc1b5]/60 bg-[#f7f1ee]/95 px-3.5 py-2.5 backdrop-blur sm:gap-3 sm:px-4 sm:py-3 lg:px-8">
          <button
            type="button"
            onMouseEnter={hoverOpen}
            onMouseLeave={hoverClose}
            onClick={toggleSidebar}
            aria-label={mobileDrawerOpen || pinned || desktopHoverOpen ? "Close navigation sidebar" : "Open navigation sidebar"}
            aria-expanded={mobileDrawerOpen || pinned || desktopHoverOpen}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#dfc1b5] bg-white text-xl text-[#2e1520] shadow-sm transition hover:border-[#9a5d52]"
          >
            ☰
          </button>
          <button
            type="button"
            onClick={() => { setTerm(""); setOpen(true); }}
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-full border border-[#dfc1b5] bg-white px-3.5 py-2 text-start text-xs text-[#6b5a56] transition hover:border-[#9a5d52] sm:gap-3 sm:px-4 sm:py-2.5 sm:text-sm lg:max-w-xl"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" className="shrink-0">
              <circle cx="11" cy="11" r="6.5" />
              <path d="m20 20-3.8-3.8" />
            </svg>
            <span className="truncate">Search orders, products, leads…</span>
            <kbd className="ms-auto hidden rounded border border-[#dfc1b5] px-1.5 text-[11px] text-[#9a5d52] sm:block">Alt+Shift+S</kbd>
          </button>
          <div className="flex shrink-0 items-center gap-2.5 text-xs sm:gap-3 sm:text-sm">
            <span className="hidden text-xs text-[#6b5a56] md:inline">
              {actor.name} · {ROLE_LABEL[actor.role]}
            </span>
            <a href="/" target="_blank" rel="noreferrer" className="hidden text-[#9a5d52] underline underline-offset-4 lg:inline">View site ↗</a>
            {actor.role === "super" && <a href="/admin?tab=settings" className="hidden text-[#9a5d52] underline underline-offset-4 sm:inline lg:hidden">Settings</a>}
            <form action={logout} className="lg:hidden"><button className="text-[#9a5d52] underline underline-offset-4">Logout</button></form>
          </div>
        </header>

        <main className="mx-auto max-w-[1500px] px-3.5 pt-4 pb-20 sm:px-4 sm:pt-6 lg:px-8 lg:py-8">
          {lowStockAlert && effectiveStockBadge > 0 && (
            <div role="alert" className="mb-4 rounded-xl border border-[#e8c987] bg-[#fbf3dd] px-3.5 py-2.5 text-xs font-medium text-[#5b4310]">
              Low-stock alert: {effectiveStockBadge} product(s) have 10 or fewer units. Open Warehouse Inventory to replenish.
            </div>
          )}
          {isGuest && (
            <div className="mb-4 flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#dfc1b5]/70 bg-white px-4 py-2.5 shadow-xs">
              <span className="inline-flex items-center gap-2 rounded-full bg-[#fdf0eb] px-3 py-1 text-[11.5px] font-semibold text-[#9a5d52]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#9a5d52]" aria-hidden="true" />
                Guest Preview · Glova Operations Portal
              </span>
              <span className="text-[11.5px] text-[#6b5a56]">Feel free to explore every screen — product editor, warehouse, orders and settings are all interactive. Unit costs, stock valuation, profit margins and UAE VAT liability are redacted.</span>
            </div>
          )}
          {/* Only the active tab is mounted; the key guarantees the old panel is fully unmounted. */}
          {mountedTab === tab ? <div key={tab}>{children}</div> : null}
        </main>
      </div>

      {/* Sticky Mobile Bottom Quick-Nav Bar (< lg) */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#dfc1b5]/80 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/90 shadow-[0_-2px_12px_rgba(46,21,32,0.06)] lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-4">
          {MOBILE_BOTTOM_NAV.map((item) => {
            const active = tab === item.id;
            const count = counters[item.id];
            return (
              <a
                key={item.id}
                href={`/admin?tab=${item.id}`}
                aria-current={active ? "page" : undefined}
                onClick={() => setMobileDrawerOpen(false)}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] transition ${
                  active ? "font-semibold text-[#9a5d52]" : "font-medium text-[#6b5a56] hover:text-[#2e1520]"
                }`}
              >
                {active && <span aria-hidden="true" className="absolute inset-x-4 top-0 h-0.5 rounded-b-full bg-[#9a5d52]" />}
                <span className="relative inline-flex">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? "2" : "1.7"} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={item.icon} />
                  </svg>
                  {!!count && (
                    <span className="absolute -right-2.5 -top-1.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-[#9a5d52] px-1 text-[9px] font-bold leading-4 text-white">
                      {count}
                    </span>
                  )}
                </span>
                <span className="truncate">{item.label}</span>
              </a>
            );
          })}
        </div>
      </nav>

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-[#2e1520]/60 p-3 backdrop-blur-sm sm:p-4" onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="Global search" className="max-h-[90vh] w-[95vw] max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center gap-3 border-b border-[#dfc1b5]/60 px-4 py-3">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-3.8-3.8" /></svg>
              <input ref={inputRef} value={term} onChange={(event) => setTerm(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && results[0]) window.location.assign(results[0].href); }} placeholder="Search by order #, name, e-mail, phone, product or company…" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
              <button type="button" onClick={() => setOpen(false)} aria-label="Close search" className="h-8 w-8 shrink-0 rounded-full border border-[#dfc1b5] text-lg leading-none">×</button>
            </div>
            <ul className="max-h-[65vh] overflow-y-auto p-2">
              {results.length === 0 && <li className="px-4 py-8 text-center text-sm text-[#6b5a56]">No matches.</li>}
              {results.map((item, position) => (
                <li key={`${item.type}-${item.href}-${position}`}>
                  <a href={item.href} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition hover:bg-[#f7f1ee]">
                    <span className={`w-20 shrink-0 rounded-full px-2 py-0.5 text-center text-[11px] font-medium text-white ${BADGE[item.type]}`}>{item.type}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
                    <span className="hidden shrink-0 text-xs text-[#6b5a56] sm:block">{item.hint}</span>
                  </a>
                </li>
              ))}
            </ul>
            <p className="border-t border-[#dfc1b5]/60 px-4 py-2 text-[11px] text-[#6b5a56]">Enter opens the first result · Esc closes</p>
          </div>
        </div>
      )}
    </div>
  );
}
