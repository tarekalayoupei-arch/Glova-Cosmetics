"use client";

import { useMemo, useRef, useState } from "react";
import { brandsFor, defaultBrandLogo, parseBrandsConfig } from "@/lib/brands-config";
import type { BrandItem } from "@/lib/brands-config";
import ImageInput from "./ImageInput";

type Row = BrandItem & { key: number };
const input = "w-full rounded-lg border border-[#dfc1b5] bg-white px-3 py-2 text-sm outline-none focus:border-[#9a5d52]";
const small = "rounded-full border border-[#dfc1b5] bg-white px-2.5 py-1 text-xs transition hover:border-[#9a5d52] disabled:opacity-40";

/** Editor for the "Brands We Carry" strip. The result is written into two hidden fields of the settings form. */
export default function BrandsManager({ value, fallbackList }: { value: string; fallbackList: string }) {
  const nextKey = useRef(1);
  const [rows, setRows] = useState<Row[]>(() => {
    const saved = parseBrandsConfig(value);
    const base = saved ?? brandsFor({ brandsList: fallbackList });
    return base.map((item) => ({ ...item, key: nextKey.current++ }));
  });

  const update = (key: number, patch: Partial<Row>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const move = (index: number, step: number) =>
    setRows((current) => {
      const target = index + step;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  // What the settings form saves: the structured list, plus the old text list so nothing else breaks.
  const saved = useMemo(() => rows.map(({ name, logo, active }) => ({ name: name.trim(), logo: logo.trim(), active })), [rows]);
  const activeNames = saved.filter((item) => item.active).map((item) => item.name).filter(Boolean).join(", ");

  return (
    <div className="space-y-3 md:col-span-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-[#4a2535]">Brands, in display order</p>
          <p className="mt-1 text-xs text-[#6b5a56]">Add a brand, upload its logo, hide it or move it. Hidden brands stay saved but are not shown in the shop.</p>
        </div>
        <button type="button" onClick={() => setRows((current) => [...current, { key: nextKey.current++, name: "", logo: "", active: true }])} className="rounded-full bg-[#2e1520] px-4 py-2 text-xs font-medium text-white transition hover:opacity-90">
          Add brand
        </button>
      </div>
      <ol className="space-y-2">
        {rows.length === 0 && <li className="rounded-xl border border-dashed border-[#dfc1b5] p-6 text-center text-sm text-[#6b5a56]">No brands yet. Click “Add brand”.</li>}
        {rows.map((row, index) => (
          <li key={row.key} className="grid items-start gap-3 rounded-xl border border-[#dfc1b5]/60 bg-[#fdf8f6] p-3 md:grid-cols-[56px_minmax(0,1fr)_minmax(0,1.2fr)_auto]">
            <img src={row.logo || defaultBrandLogo(row.name) || undefined} alt="" className="h-14 w-14 rounded-lg border border-[#dfc1b5] bg-white object-contain p-1" />
            <input value={row.name} onChange={(event) => update(row.key, { name: event.target.value })} placeholder="Brand name" aria-label={`Brand name ${index + 1}`} className={input} />
            <ImageInput key={row.key} defaultValue={row.logo} label={`Logo for brand ${index + 1}`} placeholder="Logo URL or upload" onChange={(logo) => update(row.key, { logo })} />
            <div className="flex flex-wrap items-center gap-2 md:justify-end">
              <label className="flex items-center gap-1.5 text-xs">
                <input type="checkbox" checked={row.active} onChange={(event) => update(row.key, { active: event.target.checked })} className="h-4 w-4 accent-[#9a5d52]" />
                Shown
              </label>
              <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label={`Move ${row.name || "brand"} up`} title="Move up" className={small}>↑</button>
              <button type="button" onClick={() => move(index, 1)} disabled={index === rows.length - 1} aria-label={`Move ${row.name || "brand"} down`} title="Move down" className={small}>↓</button>
              <button type="button" onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))} aria-label={`Delete ${row.name || "brand"}`} className="px-2 py-1 text-xs text-[#b2453a] underline underline-offset-4">Delete</button>
            </div>
          </li>
        ))}
      </ol>
      <input type="hidden" name="brandsConfig" value={JSON.stringify(saved)} />
      <input type="hidden" name="brandsList" value={activeNames} />
    </div>
  );
}
