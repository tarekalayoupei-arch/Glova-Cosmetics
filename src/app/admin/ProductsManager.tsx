"use client";

import { useEffect, useMemo, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { bulkProducts, getProductVideoUrl, quickEditProduct } from "./actions";
import ExportCsv from "./ExportCsv";
import { WholesalePrintButton } from "./WholesaleCatalog";

export type ProductRow = { id: number; name: string; nameAr: string; brand: string; category: string; size: string; description: string; price: number; stock: number | null; visible: boolean; featured: boolean; badge: string; image: string; costPrice?: number | null; wholesalePrice?: number | null; wholesaleMoq?: number | null };

function Saving() {
  const { pending } = useFormStatus();
  return pending ? <span className="text-[10px] font-medium text-[#9a5d52]">Saving…</span> : null;
}

/** A one-field form: the change is saved as soon as the field is left or Enter is pressed. */
function Quick({ id, field, className, children }: { id: number; field: string; className?: string; children: ReactNode }) {
  return (
    <form action={quickEditProduct} className={`flex items-center gap-1.5 ${className ?? ""}`}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="field" value={field} />
      {children}
      <Saving />
    </form>
  );
}

const save = (element: HTMLInputElement) => element.form?.requestSubmit();
const onEnter = (event: KeyboardEvent<HTMLInputElement>) => {
  if (event.key === "Enter") {
    event.preventDefault();
    save(event.currentTarget);
  }
};

const panel = "rounded-2xl border border-[#dfc1b5]/60 bg-white shadow-xs";
const input = "rounded-lg border border-[#dfc1b5] bg-white px-3 py-1.5 text-[13px] outline-none focus:border-[#9a5d52]";
const dark = "rounded-full bg-[#2e1520] px-4 py-2 text-xs font-medium text-white transition hover:opacity-90";

export default function ProductsManager({ list, currency, lowStockAlert = true, showProfit = true }: { list: ProductRow[]; currency: string; lowStockAlert?: boolean; showProfit?: boolean }) {
  const [query, setQuery] = useState("");
  const [brand, setBrand] = useState("all");
  const [category, setCategory] = useState("all");
  const [stock, setStock] = useState("all");
  const [selected, setSelected] = useState<number[]>([]);
  const [videoUrls, setVideoUrls] = useState<Record<number, string>>({});

  useEffect(() => {
    let active = true;
    Promise.all(list.map(async (product) => [product.id, await getProductVideoUrl(product.id)] as const)).then((entries) => {
      if (active) setVideoUrls(Object.fromEntries(entries));
    }).catch(() => { /* Video fields remain editable even if metadata cannot load. */ });
    return () => { active = false; };
  }, [list]);

  const brands = useMemo(() => [...new Set(list.map((product) => product.brand).filter(Boolean))].sort(), [list]);
  const categories = useMemo(() => [...new Set(list.map((product) => product.category))].sort(), [list]);
  const shown = useMemo(() => {
    const wanted = query.trim().toLowerCase();
    return list.filter((product) => (brand === "all" || product.brand === brand) && (category === "all" || product.category === category)
      && (stock === "all" || (stock === "out" ? product.stock === 0 : stock === "low" ? product.stock !== null && product.stock <= 5 : product.stock === null || product.stock > 5))
      && (!wanted || `${product.name} ${product.nameAr} ${product.brand} ${product.category}`.toLowerCase().includes(wanted)));
  }, [list, query, brand, category, stock]);
  const toggle = (id: number) => setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));

  const csv = [["ID", "Name", "Name (Arabic)", "Brand", "Category", "Size", "Description", "Price (AED)", "Stock", "Badge", "Visible", "Featured"],
    ...shown.map((product) => [product.id, product.name, product.nameAr, product.brand, product.category, product.size, product.description, (product.price / 100).toFixed(2), product.stock ?? "", product.badge, product.visible ? "Yes" : "No", product.featured ? "Yes" : "No"])];

  return (
    <section className={panel} aria-labelledby="catalog-title">
      {lowStockAlert && list.some((product) => product.stock !== null && product.stock <= 10) && (
        <div role="alert" className="border-b border-[#e8c987] bg-[#fbf3dd] px-4 py-2 text-xs font-medium text-[#5b4310]">
          Low-stock alert: {list.filter((product) => product.stock !== null && product.stock <= 10).length} product(s) at 10 units or fewer.
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f1e4df] p-4">
        <div>
          <h2 id="catalog-title" className="font-serif text-2xl italic text-[#9a5d52]">Catalog &amp; inventory</h2>
          <p className="text-xs text-[#6b5a56]">{list.length} products · edit price, stock, badge, visibility and the featured star directly.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <WholesalePrintButton items={list} currency={currency} />
          <ExportCsv filename="glova-catalog.csv" rows={csv} label="Export catalog CSV" />
        </div>
      </div>

      {/* Stacked 2-column filter grid on mobile · Horizontal bar on md+ */}
      <div className="grid grid-cols-2 gap-2 p-3 md:flex md:flex-wrap md:items-center">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name, Arabic name, brand…"
          aria-label="Search products"
          className={`${input} col-span-2 py-2 md:min-w-52 md:flex-1`}
        />
        <select value={brand} onChange={(event) => setBrand(event.target.value)} aria-label="Filter by brand" className={`${input} py-2`}>
          <option value="all">All brands</option>
          {brands.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by category" className={`${input} py-2`}>
          <option value="all">All categories</option>
          {categories.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select value={stock} onChange={(event) => setStock(event.target.value)} aria-label="Filter by stock" className={`${input} col-span-2 py-2 md:col-span-1`}>
          <option value="all">Any stock level</option>
          <option value="low">Low stock (≤ 5)</option>
          <option value="out">Out of stock</option>
          <option value="ok">In stock</option>
        </select>
      </div>

      {selected.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-y border-[#9a5d52]/40 bg-[#fbf5f2] px-3 py-2 text-xs">
          <span className="font-medium">{selected.length} selected</span>
          <form action={bulkProducts}><input type="hidden" name="ids" value={selected.join(",")} /><input type="hidden" name="action" value="show" /><button className={dark}>Show in shop</button></form>
          <form action={bulkProducts}><input type="hidden" name="ids" value={selected.join(",")} /><input type="hidden" name="action" value="hide" /><button className={dark}>Hide from shop</button></form>
          <form action={bulkProducts} className="flex items-center gap-2">
            <input type="hidden" name="ids" value={selected.join(",")} />
            <input type="hidden" name="action" value="badge" />
            <input name="badge" maxLength={40} placeholder="Badge, e.g. Bestseller" aria-label="Badge for selected products" className={`${input} py-2`} />
            <button className={dark}>Set badge</button>
          </form>
          <button type="button" onClick={() => setSelected([])} className="text-[#9a5d52] underline underline-offset-4">Clear</button>
        </div>
      )}

      {/* Mobile Touch-Friendly Product Cards (< md) */}
      <div className="space-y-3 p-3 md:hidden">
        {shown.length === 0 && (
          <p className="py-10 text-center text-sm text-[#6b5a56]">No products match.</p>
        )}
        {shown.map((product) => (
          <article key={product.id} className="space-y-2.5 rounded-xl border border-[#dfc1b5]/70 bg-white p-3.5 shadow-xs">
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                aria-label={`Select ${product.name}`}
                checked={selected.includes(product.id)}
                onChange={() => toggle(product.id)}
                className="mt-1 h-4 w-4 shrink-0 accent-[#9a5d52]"
              />
              <img src={product.image} alt="" className="h-14 w-14 min-w-[56px] shrink-0 rounded-lg border border-[#ead7cf] bg-white object-contain p-1" />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-xs font-semibold leading-4 text-[#2e1520]">{product.name}</p>
                {product.nameAr && <p className="mt-0.5 truncate text-xs text-[#6b5a56]" dir="rtl" lang="ar">{product.nameAr}</p>}
                <p className="mt-0.5 text-[11px] text-[#6b5a56]">{product.brand || "—"} · {product.category}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <a href={`/admin?tab=products&edit=${product.id}`} className="rounded-full border border-[#9a5d52] px-2.5 py-0.5 text-[11px] font-medium text-[#9a5d52]">
                  Edit
                </a>
                <div className="flex items-center gap-2">
                  <Quick id={product.id} field="visible">
                    <label className="flex items-center gap-1 text-[10px] text-[#6b5a56]">
                      <input type="checkbox" name="value" value="true" defaultChecked={product.visible} onChange={(event) => event.currentTarget.form?.requestSubmit()} aria-label={`${product.name} visible in shop`} className="h-4 w-4 accent-[#9a5d52]" />
                      Vis
                    </label>
                  </Quick>
                  <Quick id={product.id} field="featured">
                    <input type="checkbox" name="value" value="true" defaultChecked={product.featured} onChange={(event) => event.currentTarget.form?.requestSubmit()} aria-label={`${product.name} featured`} className="h-5 w-5 cursor-pointer appearance-none text-xl leading-none text-[#e0b35a] outline-none before:content-['☆'] checked:before:content-['★']" />
                  </Quick>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-0.5">
                <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">RETAIL</span>
                <Quick id={product.id} field="price">
                  <input name="value" type="number" step="0.01" min="0" defaultValue={(product.price / 100).toFixed(2)} onBlur={(event) => save(event.currentTarget)} onKeyDown={onEnter} aria-label={`Price of ${product.name}`} className={`${input} w-full py-2 text-xs`} />
                </Quick>
              </div>
              <div className="space-y-0.5">
                <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">COST</span>
                <Quick id={product.id} field="costPrice">
                  <input name="value" type="number" step="0.01" min="0" defaultValue={product.costPrice != null ? (product.costPrice / 100).toFixed(2) : ""} placeholder="—" onBlur={(event) => save(event.currentTarget)} onKeyDown={onEnter} aria-label={`Cost price of ${product.name}`} className={`${input} w-full py-2 text-xs`} />
                </Quick>
              </div>
              <div className="space-y-0.5">
                <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">STOCK</span>
                <Quick id={product.id} field="stock">
                  <input name="value" type="number" min="0" step="1" defaultValue={product.stock ?? ""} placeholder="—" onBlur={(event) => save(event.currentTarget)} onKeyDown={onEnter} aria-label={`Stock of ${product.name}`} className={`${input} w-full py-2 text-xs ${product.stock === 0 ? "bg-[#fdecea]" : product.stock !== null && product.stock <= 5 ? "bg-[#fbf3dd]" : ""}`} />
                </Quick>
              </div>
              <div className="space-y-0.5">
                <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">WHOLESALE</span>
                <Quick id={product.id} field="wholesalePrice">
                  <input name="value" type="number" step="0.01" min="0" defaultValue={product.wholesalePrice != null ? (product.wholesalePrice / 100).toFixed(2) : ""} placeholder="—" onBlur={(event) => save(event.currentTarget)} onKeyDown={onEnter} aria-label={`Wholesale price of ${product.name}`} className={`${input} w-full py-2 text-xs`} />
                </Quick>
              </div>
              <div className="space-y-0.5">
                <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">MOQ</span>
                <Quick id={product.id} field="wholesaleMoq">
                  <input name="value" type="number" min="0" step="1" defaultValue={product.wholesaleMoq ?? ""} placeholder="MOQ" onBlur={(event) => save(event.currentTarget)} onKeyDown={onEnter} aria-label={`Wholesale MOQ of ${product.name}`} className={`${input} w-full py-2 text-xs`} />
                </Quick>
              </div>
              <div className="space-y-0.5">
                <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">BADGE</span>
                <Quick id={product.id} field="badge">
                  <input name="value" maxLength={40} defaultValue={product.badge} placeholder="—" onBlur={(event) => save(event.currentTarget)} onKeyDown={onEnter} aria-label={`Badge of ${product.name}`} className={`${input} w-full py-2 text-xs`} />
                </Quick>
              </div>
            </div>

            {showProfit && product.costPrice != null && (
              <div className="flex items-center justify-between rounded-lg bg-[#fdfaf8] px-2.5 py-1.5 text-[11px]">
                <span className="font-semibold text-[#1d5634]">Profit: {currency}{((product.price - product.costPrice) / 100).toFixed(2)}</span>
                <span className="text-[#6b5a56]">Margin: {product.price > 0 ? `${Math.round(((product.price - product.costPrice) / product.price) * 100)}%` : "—"}</span>
              </div>
            )}
          </article>
        ))}
      </div>

      {/* Desktop Sticky Table (md: and up — untouched) */}
      <div className="hidden max-h-[calc(100dvh-210px)] overflow-auto rounded-b-2xl md:block">
        <table className="w-full min-w-0 table-fixed text-left text-xs">
          <colgroup>
            <col className="w-[3%]" />
            <col className="w-[16%]" />
            <col className="w-[10%]" />
            <col className="w-[7%]" />
            <col className="w-[7%]" />
            {showProfit && <><col className="w-[7%]" /><col className="w-[5%]" /></>}
            <col className="w-[7%]" />
            <col className="w-[5%]" />
            <col className="w-[6%]" />
            <col className="w-[9%]" />
            <col className="w-[5%]" />
            <col className="w-[5%]" />
            <col className="w-[6%]" />
          </colgroup>
          <thead className="sticky top-0 z-20 bg-[#faf6f4] text-[11px] uppercase tracking-wider text-[#9a5d52] shadow-xs">
            <tr>
              <th className="sticky top-0 z-20 w-10 bg-[#faf6f4] px-1.5 py-2"><input type="checkbox" aria-label="Select all shown products" checked={shown.length > 0 && shown.every((product) => selected.includes(product.id))} onChange={() => setSelected(shown.every((product) => selected.includes(product.id)) ? [] : shown.map((product) => product.id))} className="accent-[#9a5d52]" /></th>
              <th className="sticky top-0 z-20 bg-[#faf6f4] px-1.5 py-2 font-semibold">PRODUCT</th><th className="sticky top-0 z-20 bg-[#faf6f4] px-1.5 py-2 font-semibold">BRAND · CAT</th><th className="sticky top-0 z-20 bg-[#faf6f4] px-1.5 py-2 font-semibold">RETAIL</th><th className="sticky top-0 z-20 bg-[#faf6f4] px-1.5 py-2 font-semibold">COST</th>{showProfit && <><th className="sticky top-0 z-20 bg-[#faf6f4] px-1.5 py-2 font-semibold">PROFIT</th><th className="sticky top-0 z-20 bg-[#faf6f4] px-1.5 py-2 font-semibold">MARGIN</th></>}<th className="sticky top-0 z-20 bg-[#faf6f4] px-1.5 py-2 font-semibold">WHOLESALE</th><th className="sticky top-0 z-20 bg-[#faf6f4] px-1.5 py-2 font-semibold">MOQ</th><th className="sticky top-0 z-20 bg-[#faf6f4] px-1.5 py-2 font-semibold">STOCK</th><th className="sticky top-0 z-20 bg-[#faf6f4] px-1.5 py-2 font-semibold">BADGE</th><th className="sticky top-0 z-20 bg-[#faf6f4] px-1.5 py-2 font-semibold">VISIBLE</th><th className="sticky top-0 z-20 bg-[#faf6f4] px-1.5 py-2 font-semibold">FEATURED</th><th className="sticky top-0 z-20 bg-[#faf6f4] px-1.5 py-2 font-semibold">ACTIONS</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={showProfit ? 14 : 12} className="px-3 py-10 text-center text-[#6b5a56]">No products match.</td></tr>}
            {shown.map((product) => (
              <tr key={product.id} className="border-t border-[#f1e4df]">
                <td className="px-1.5 py-1.5"><input type="checkbox" aria-label={`Select ${product.name}`} checked={selected.includes(product.id)} onChange={() => toggle(product.id)} className="accent-[#9a5d52]" /></td>
                <td className="px-1.5 py-1.5">
                  <div className="flex items-center gap-2">
                    <img src={product.image} alt="" className="h-9 w-9 shrink-0 rounded-lg bg-[#fdf0eb] object-contain p-1" />
                    <div className="min-w-0">
                      <p className="truncate font-medium">{product.name}</p>
                      {product.nameAr && <p className="truncate text-xs text-[#6b5a56]" dir="rtl" lang="ar">{product.nameAr}</p>}
                      <Quick id={product.id} field="videoUrl">
                        <input name="value" type="url" value={videoUrls[product.id] || ""} onChange={(event) => setVideoUrls((current) => ({ ...current, [product.id]: event.target.value }))} onBlur={(event) => save(event.currentTarget)} onKeyDown={onEnter} placeholder="Video URL (MP4 / YouTube)" aria-label={`Video URL for ${product.name}`} className={`${input} mt-1 w-full min-w-0 text-[10px]`} />
                      </Quick>
                    </div>
                  </div>
                </td>
                <td className="px-1.5 py-1.5 text-xs text-[#6b5a56]">{product.brand || "—"}<br />{product.category}</td>
                <td className="px-1.5 py-1.5"><Quick id={product.id} field="price"><input name="value" type="number" step="0.01" min="0" defaultValue={(product.price / 100).toFixed(2)} onBlur={(event) => save(event.currentTarget)} onKeyDown={onEnter} aria-label={`Price of ${product.name}`} className={`${input} w-16`} /></Quick></td>
                <td className="px-1.5 py-1.5"><Quick id={product.id} field="costPrice"><input name="value" type="number" step="0.01" min="0" defaultValue={product.costPrice != null ? (product.costPrice / 100).toFixed(2) : ""} placeholder="Optional" onBlur={(event) => save(event.currentTarget)} onKeyDown={onEnter} aria-label={`Cost price of ${product.name}`} className={`${input} w-14`} /></Quick></td>
                {showProfit && <td className="px-1.5 py-1.5 text-xs font-semibold text-[#1d5634]">{product.costPrice != null ? `${currency}${((product.price - product.costPrice) / 100).toFixed(2)}` : "—"}</td>}
                {showProfit && <td className="px-1.5 py-1.5 text-xs">{product.costPrice != null && product.price > 0 ? `${Math.round(((product.price - product.costPrice) / product.price) * 100)}%` : "—"}</td>}
                <td className="px-1.5 py-1.5"><Quick id={product.id} field="wholesalePrice"><input name="value" type="number" step="0.01" min="0" defaultValue={product.wholesalePrice != null ? (product.wholesalePrice / 100).toFixed(2) : ""} placeholder="Optional" onBlur={(event) => save(event.currentTarget)} onKeyDown={onEnter} aria-label={`Wholesale price of ${product.name}`} className={`${input} w-14`} /></Quick></td>
                <td className="px-1.5 py-1.5"><Quick id={product.id} field="wholesaleMoq"><input name="value" type="number" min="0" step="1" defaultValue={product.wholesaleMoq ?? ""} placeholder="MOQ" onBlur={(event) => save(event.currentTarget)} onKeyDown={onEnter} aria-label={`Wholesale MOQ of ${product.name}`} className={`${input} w-14`} /></Quick></td>
                <td className="px-1.5 py-1.5"><Quick id={product.id} field="stock"><input name="value" type="number" min="0" step="1" defaultValue={product.stock ?? ""} placeholder="—" onBlur={(event) => save(event.currentTarget)} onKeyDown={onEnter} aria-label={`Stock of ${product.name}`} className={`${input} w-14 ${product.stock === 0 ? "bg-[#fdecea]" : product.stock !== null && product.stock <= 5 ? "bg-[#fbf3dd]" : ""}`} /></Quick></td>
                <td className="px-1.5 py-1.5"><Quick id={product.id} field="badge"><input name="value" maxLength={40} defaultValue={product.badge} placeholder="—" onBlur={(event) => save(event.currentTarget)} onKeyDown={onEnter} aria-label={`Badge of ${product.name}`} className={`${input} w-20`} /></Quick></td>
                <td className="px-1.5 py-1.5"><Quick id={product.id} field="visible"><input type="checkbox" name="value" value="true" defaultChecked={product.visible} onChange={(event) => event.currentTarget.form?.requestSubmit()} aria-label={`${product.name} visible in shop`} className="h-4 w-4 accent-[#9a5d52]" /></Quick></td>
                <td className="px-1.5 py-1.5"><Quick id={product.id} field="featured"><input type="checkbox" name="value" value="true" defaultChecked={product.featured} onChange={(event) => event.currentTarget.form?.requestSubmit()} aria-label={`${product.name} featured`} className="h-5 w-5 cursor-pointer appearance-none text-xl leading-none text-[#e0b35a] outline-none before:content-['☆'] checked:before:content-['★']" /></Quick></td>
                <td className="px-1.5 py-1.5"><a href={`/admin?tab=products&edit=${product.id}`} className="text-xs text-[#9a5d52] underline underline-offset-4">Edit</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
