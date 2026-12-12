"use client";

import { useState } from "react";
import type { ProductRow } from "./ProductsManager";
import { quickEditProduct } from "./actions";

export default function WarehouseInventory({ list }: { list: ProductRow[] }) {
  const [query, setQuery] = useState("");
  const shown = list.filter((p) => !query || `${p.brand} ${p.name}`.toLowerCase().includes(query.toLowerCase()));
  return <section className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-5 shadow-xs"><h1 className="font-serif text-3xl italic text-[#9a5d52]">Warehouse Inventory</h1><p className="mt-1 text-xs text-[#6b5a56]">Stock-level access only. Pricing, costs and system settings are restricted.</p><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search product or brand…" className="mt-4 w-full rounded-lg border border-[#dfc1b5] px-3 py-2 text-sm" /><div className="mt-4 space-y-2">{shown.map((p) => <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-[#f1e4df] p-3 text-sm"><span className="min-w-0 flex-1"><b>{p.brand}</b> · {p.name}</span><span className={`text-xs ${p.stock === 0 ? "text-[#b2453a]" : "text-[#6b5a56]"}`}>{p.stock === 0 ? "Out of stock" : `${p.stock ?? "∞"} units`}</span><form action={quickEditProduct} className="flex gap-2"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="field" value="stock" /><input name="value" type="number" min="0" defaultValue={p.stock ?? ""} className="w-24 rounded-lg border border-[#dfc1b5] px-2 py-1.5 text-xs" /><button className="rounded-full bg-[#2e1520] px-3 py-1.5 text-xs text-white">Save stock</button></form></div>)}</div></section>;
}
