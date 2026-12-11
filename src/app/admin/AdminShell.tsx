"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { logout } from "./actions";

export type SearchItem = { type: "Order" | "Product" | "Customer" | "Lead"; label: string; hint: string; href: string };
export type Tab = "overview" | "orders" | "crm" | "products" | "promotions" | "subscribers" | "settings";

const NAV: { id: Tab; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "M3 12l9-8 9 8v8a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" },
  { id: "orders", label: "Orders", icon: "M4 8h16v12H4zM4 8l2-4h12l2 4M10 12h4" },
  { id: "crm", label: "CRM & Leads", icon: "M12 11a3.5 3.5 0 1 0-3.5-3.5A3.5 3.5 0 0 0 12 11zm-7 9a7 7 0 0 1 14 0" },
  { id: "products", label: "Products", icon: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12v9M4 7.5l8 4.5 8-4.5" },
  { id: "promotions", label: "Promotions", icon: "M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2 8 12.7 4 8.8 9.5 8z" },
  { id: "subscribers", label: "Subscribers", icon: "M3 6h18v12H3zM3 7l9 6 9-6" },
  { id: "settings", label: "System Settings", icon: "M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6" },
];

const BADGE: Record<SearchItem["type"], string> = { Order: "bg-[#9a5d52]", Product: "bg-[#5b6b7a]", Customer: "bg-[#2f6b4a]", Lead: "bg-[#8a6d1f]" };

export default function AdminShell({ brandName, tab, badges, index, children }: { brandName: string; tab: string; badges: { orders: number; leads: number; stock: number }; index: SearchItem[]; children: ReactNode }) {
  const [dense, setDense] = useState(false);
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // Table density is a personal preference, remembered in this browser.
  useEffect(() => {
    try {
      setDense(localStorage.getItem("glova_density") === "compact");
    } catch {
      /* Storage may be unavailable. */
    }
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = !!target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable);
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      } else if (event.key === "/" && !typing) {
        event.preventDefault();
        setOpen(true);
      } else if (event.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (open) {
      setTerm("");
      const frame = requestAnimationFrame(() => inputRef.current?.focus());
      return () => cancelAnimationFrame(frame);
    }
  }, [open]);

  const results = useMemo(() => {
    const wanted = term.trim().toLowerCase();
    const list = wanted ? index.filter((item) => `${item.label} ${item.hint}`.toLowerCase().includes(wanted)) : index.slice(0, 8);
    return list.slice(0, 12);
  }, [index, term]);

  const counters: Partial<Record<Tab, number>> = { orders: badges.orders, crm: badges.leads, products: badges.stock };

  return (
    <div className="min-h-screen bg-[#f7f1ee] text-[#2e1520] lg:grid lg:grid-cols-[256px_minmax(0,1fr)]" data-density={dense ? "compact" : "comfortable"} style={{ "--cell": dense ? "0.4rem" : "0.8rem" } as CSSProperties}>
      <aside className="bg-[#2e1520] text-[#f1e2dc] lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="hidden px-5 pb-2 pt-6 lg:block">
          <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-[#c9a19a]">Glova Control Center</p>
          <p className="mt-1 font-serif text-2xl italic">{brandName}</p>
        </div>
        <nav aria-label="Admin sections" className="flex gap-1 overflow-x-auto px-2 py-2 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-3 lg:py-5">
          {NAV.map((item) => {
            const active = tab === item.id;
            const count = counters[item.id];
            return (
              <a
                key={item.id}
                href={`/admin?tab=${item.id}`}
                aria-current={active ? "page" : undefined}
                className={`flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm transition lg:justify-start ${active ? "bg-[#9a5d52] font-medium text-white" : "text-[#e6d3cc] hover:bg-white/10 hover:text-white"}`}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={item.icon} />
                </svg>
                <span className="flex-1">{item.label}</span>
                {!!count && <span className="rounded-full bg-[#e3b3a8] px-2 py-0.5 text-[11px] font-semibold leading-4 text-[#2e1520]">{count}</span>}
              </a>
            );
          })}
        </nav>
        <div className="mt-auto hidden items-center justify-between gap-2 px-5 pb-5 pt-3 text-xs lg:flex">
          <div className="flex rounded-full border border-white/20 p-0.5" role="group" aria-label="Table density">
            {(["comfortable", "compact"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setDense(mode === "compact");
                  try {
                    localStorage.setItem("glova_density", mode);
                  } catch {
                    /* Storage may be unavailable. */
                  }
                }}
                aria-pressed={dense === (mode === "compact")}
                className={`rounded-full px-3 py-1.5 transition ${dense === (mode === "compact") ? "bg-[#9a5d52] text-white" : "text-[#e6d3cc] hover:text-white"}`}
              >
                {mode === "compact" ? "Compact ERP" : "Comfortable"}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <a href="/" target="_blank" rel="noreferrer" className="text-[#dfc1b5] underline underline-offset-4">View site ↗</a>
            <form action={logout}><button className="text-[#dfc1b5] underline underline-offset-4">Logout</button></form>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex flex-wrap items-center gap-3 border-b border-[#dfc1b5]/60 bg-[#f7f1ee]/95 px-4 py-3 backdrop-blur lg:px-8">
          <button type="button" onClick={() => setOpen(true)} className="flex min-w-0 flex-1 items-center gap-3 rounded-full border border-[#dfc1b5] bg-white px-4 py-2.5 text-start text-sm text-[#6b5a56] transition hover:border-[#9a5d52] lg:max-w-xl">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-3.8-3.8" /></svg>
            <span className="truncate">Search orders, products, customers, leads…</span>
            <kbd className="ms-auto hidden rounded border border-[#dfc1b5] px-1.5 text-[11px] text-[#9a5d52] sm:block">Ctrl K</kbd>
          </button>
          <div className="flex items-center gap-3 text-sm">
            <div className="flex rounded-full border border-[#dfc1b5] bg-white p-0.5 lg:hidden" role="group" aria-label="Table density">
              <button type="button" onClick={() => setDense(false)} aria-pressed={!dense} className={`rounded-full px-3 py-1.5 text-xs ${!dense ? "bg-[#2e1520] text-white" : ""}`}>Comfortable</button>
              <button type="button" onClick={() => setDense(true)} aria-pressed={dense} className={`rounded-full px-3 py-1.5 text-xs ${dense ? "bg-[#2e1520] text-white" : ""}`}>Compact</button>
            </div>
            <a href="/" target="_blank" rel="noreferrer" className="hidden text-[#9a5d52] underline underline-offset-4 lg:inline">View site ↗</a>
            <a href="/admin?tab=settings" className="text-[#9a5d52] underline underline-offset-4 lg:hidden">Settings</a>
            <form action={logout} className="lg:hidden"><button className="text-[#9a5d52] underline underline-offset-4">Logout</button></form>
          </div>
        </header>

        <main className="mx-auto max-w-[1500px] px-4 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-[#2e1520]/60 p-4 backdrop-blur-sm" onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="Global search" className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center gap-3 border-b border-[#dfc1b5]/60 px-4 py-3">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-3.8-3.8" /></svg>
              <input
                ref={inputRef}
                value={term}
                onChange={(event) => setTerm(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && results[0]) window.location.assign(results[0].href);
                }}
                placeholder="Search by order #, name, e-mail, phone, product or company…"
                className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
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
