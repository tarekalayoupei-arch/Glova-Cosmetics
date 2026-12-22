"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { AdminRole } from "@/lib/team";
import { logout } from "./actions";

export type SearchItem = { type: "Order" | "Product" | "Customer" | "Lead"; label: string; hint: string; href: string };
export type Tab = "overview" | "orders" | "crm" | "products" | "warehouse" | "wholesale" | "promotions" | "subscribers" | "team" | "settings";

const NAV: { id: Tab; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "M3 12l9-8 9 8v8a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" },
  { id: "orders", label: "Orders", icon: "M4 8h16v12H4zM4 8l2-4h12l2 4M10 12h4" },
  { id: "crm", label: "CRM & Leads", icon: "M12 11a3.5 3.5 0 1 0-3.5-3.5A3.5 3.5 0 0 0 12 11zm-7 9a7 7 0 0 1 14 0" },
  { id: "products", label: "Products", icon: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12v9M4 7.5l8 4.5 8-4.5" },
  { id: "warehouse", label: "Warehouse Inventory", icon: "M3 9h18v11H3zM7 9V5h10v4M7 13h4M7 16h7" },
  { id: "wholesale", label: "Wholesale Catalog", icon: "M4 6h16M4 12h16M4 18h10M17 16l3 3-3 3" },
  { id: "team", label: "Team & Audit", icon: "M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8M17 11h5M19 8v6" },
  { id: "promotions", label: "Promotions", icon: "M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2 8 12.7 4 8.8 9.5 8z" },
  { id: "subscribers", label: "Subscribers", icon: "M3 6h18v12H3zM3 7l9 6 9-6" },
  { id: "settings", label: "System Settings", icon: "M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6" },
];

const BADGE: Record<SearchItem["type"], string> = { Order: "bg-[#9a5d52]", Product: "bg-[#5b6b7a]", Customer: "bg-[#2f6b4a]", Lead: "bg-[#8a6d1f]" };

export default function AdminShell({ brandName, tab, badges, index, children, actor, lowStockAlert = true }: { brandName: string; tab: string; badges: { orders: number; leads: number; stock: number }; index: SearchItem[]; children: ReactNode; actor: { name: string; role: AdminRole }; lowStockAlert?: boolean }) {
  const [open, setOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [term, setTerm] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const saved = localStorage.getItem("glova_admin_sidebar_pinned") === "true";
        setPinned(saved);
        setSidebarOpen(saved);
      } catch { /* The sidebar remains closed when storage is unavailable. */ }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);
  function toggleSidebar() {
    window.clearTimeout(hoverTimer.current);
    const next = !pinned;
    setPinned(next);
    setSidebarOpen(next);
    try { localStorage.setItem("glova_admin_sidebar_pinned", String(next)); } catch { /* Optional preference. */ }
  }
  function hoverOpen() {
    if (pinned) return;
    window.clearTimeout(hoverTimer.current);
    setSidebarOpen(true);
  }
  function keepSidebarHovered() {
    if (pinned || !sidebarOpen) return;
    window.clearTimeout(hoverTimer.current);
  }
  function hoverClose() {
    if (pinned) return;
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setSidebarOpen(false), 180);
  }
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);

  // Alt+Shift+S (or "/") opens the global search. Ctrl+F is left to the browser.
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

  const allowedTabs = NAV.filter((item) => actor.role === "super" || (actor.role === "warehouse" ? ["orders", "products", "warehouse"].includes(item.id) : ["crm", "subscribers", "products", "wholesale"].includes(item.id)));
  const allowedTypes = actor.role === "super" ? ["Order", "Product", "Customer", "Lead"] : actor.role === "warehouse" ? ["Order", "Product"] : ["Customer", "Lead", "Product"];
  const filteredIndex = index.filter((item) => allowedTypes.includes(item.type));
  const results = useMemo(() => {
    const wanted = term.trim().toLowerCase();
    const list = wanted ? filteredIndex.filter((item) => `${item.label} ${item.hint}`.toLowerCase().includes(wanted)) : filteredIndex.slice(0, 8);
    return list.slice(0, 12);
  }, [filteredIndex, term]);


  const counters: Partial<Record<Tab, number>> = { orders: badges.orders, crm: badges.leads, products: badges.stock };

  return (
    <div className={`min-h-screen bg-[#f7f1ee] text-[#2e1520] ${pinned ? "lg:grid lg:grid-cols-[192px_minmax(0,1fr)]" : ""}`} style={{ "--cell": "0.8rem" } as CSSProperties}>
      <aside onMouseEnter={keepSidebarHovered} onMouseLeave={hoverClose} aria-hidden={!pinned && !sidebarOpen} className={`bg-[#fdfaf8] text-[#2e1520] border-r border-[#e8d8d2] ${pinned ? "fixed inset-y-0 left-0 z-50 flex w-48 flex-col lg:sticky lg:top-0 lg:z-auto lg:h-dvh lg:w-auto" : `fixed inset-y-0 left-0 z-50 flex w-48 flex-col transition-transform duration-300 ${sidebarOpen ? "visible translate-x-0" : "pointer-events-none invisible -translate-x-full"}`}`}>
        <div className="px-3 pb-2 pt-4"><p className="font-serif text-xl italic text-[#2e1520]">Glova Control</p></div>
        <nav aria-label="Admin sections" className="flex flex-col gap-1 overflow-y-auto px-3 py-5">
          {allowedTabs.map((item) => {
            const active = tab === item.id;
            const count = counters[item.id];
            return (
              <a key={item.id} href={`/admin?tab=${item.id}`} aria-current={active ? "page" : undefined} onClick={() => { if (!pinned) setSidebarOpen(false); }} className={`flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs transition lg:justify-start ${active ? "border-s-2 border-[#9a5d52] bg-[#fdf0eb] font-semibold text-[#9a5d52]" : "text-[#6b5a56] hover:bg-[#fdf0eb] hover:text-[#9a5d52]"}`}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={item.icon} /></svg>
                <span className="flex-1">{item.label}</span>
                {!!count && <span className="rounded-full bg-[#e3b3a8] px-2 py-0.5 text-[11px] font-semibold leading-4 text-[#2e1520]">{count}</span>}
              </a>
            );
          })}
        </nav>
        <div className="mt-auto hidden items-center justify-between gap-2 px-3 pb-4 pt-3 text-xs lg:flex">
          <a href="/" target="_blank" rel="noreferrer" className="text-[#9a5d52] underline underline-offset-4">View site ↗</a>
          <form action={logout}><button className="text-[#9a5d52] underline underline-offset-4">Logout</button></form>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex flex-wrap items-center gap-3 border-b border-[#dfc1b5]/60 bg-[#f7f1ee]/95 px-4 py-3 backdrop-blur lg:px-8">
          <button type="button" onMouseEnter={hoverOpen} onMouseLeave={hoverClose} onClick={toggleSidebar} aria-label={pinned || sidebarOpen ? "Close navigation sidebar" : "Open navigation sidebar"} aria-expanded={pinned || sidebarOpen} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#dfc1b5] bg-white text-xl text-[#2e1520] shadow-sm transition hover:border-[#9a5d52]">☰</button>
          <button type="button" onClick={() => { setTerm(""); setOpen(true); }} className="flex min-w-0 flex-1 items-center gap-3 rounded-full border border-[#dfc1b5] bg-white px-4 py-2.5 text-start text-sm text-[#6b5a56] transition hover:border-[#9a5d52] lg:max-w-xl">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-3.8-3.8" /></svg>
            <span className="truncate">Search orders, products, customers, leads…</span>
            <kbd className="ms-auto hidden rounded border border-[#dfc1b5] px-1.5 text-[11px] text-[#9a5d52] sm:block">Alt+Shift+S</kbd>
          </button>
          <div className="flex items-center gap-3 text-sm"><span className="hidden text-xs text-[#6b5a56] md:inline">{actor.name} · {actor.role === "super" ? "Super Admin" : actor.role === "warehouse" ? "Warehouse" : "B2B Sales"}</span>
            <a href="/" target="_blank" rel="noreferrer" className="hidden text-[#9a5d52] underline underline-offset-4 lg:inline">View site ↗</a>
            {actor.role === "super" && <a href="/admin?tab=settings" className="text-[#9a5d52] underline underline-offset-4 lg:hidden">Settings</a>}
            <form action={logout} className="lg:hidden"><button className="text-[#9a5d52] underline underline-offset-4">Logout</button></form>
          </div>
        </header>

        <main className="mx-auto max-w-[1500px] px-4 py-6 lg:px-8 lg:py-8">{lowStockAlert && badges.stock > 0 && <div role="alert" className="mb-4 rounded-xl border border-[#e8c987] bg-[#fbf3dd] px-4 py-2.5 text-xs font-medium text-[#5b4310]">Low-stock alert: {badges.stock} product(s) have 10 or fewer units. Open Warehouse Inventory to replenish.</div>}{children}</main>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-[#2e1520]/60 p-4 backdrop-blur-sm" onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="Global search" className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center gap-3 border-b border-[#dfc1b5]/60 px-4 py-3">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-3.8-3.8" /></svg>
              <input ref={inputRef} value={term} onChange={(event) => setTerm(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && results[0]) window.location.assign(results[0].href); }} placeholder="Search by order #, name, e-mail, phone, product or company…" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
              <button type="button" onClick={() => setOpen(false)} aria-label="Close search" className="h-8 w-8 rounded-full border border-[#dfc1b5] text-lg leading-none">×</button>
            </div>
            <ul className="max-h-[60vh] overflow-y-auto p-2">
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
