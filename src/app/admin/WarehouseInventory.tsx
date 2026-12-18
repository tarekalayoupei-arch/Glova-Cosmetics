"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { FocusEvent } from "react";
import { useRouter } from "next/navigation";
import type { ProductRow } from "./ProductsManager";
import type { ProductEconomics } from "@/lib/operations";
import type { WarehouseBatch } from "@/lib/warehouse-utils";
import { warehouseUnits, fefoExpiryTone } from "@/lib/warehouse-utils";
import { deleteWarehouseBatch, importSupplierInvoice, pullWarehouseProducts, quickWarehouseAdd, saveWarehouseBatch } from "./actions";

const input = "rounded-lg border border-[#dfc1b5] bg-white px-2 py-1.5 text-xs outline-none focus:border-[#9a5d52]";
const quickLabel = "block truncate text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]";
const btn = "rounded-full border border-[#9a5d52] px-3 py-1.5 text-xs font-medium text-[#9a5d52] transition hover:bg-[#9a5d52] hover:text-white";
const TABLE_HEADERS = ["IMG", "PRODUCT TITLE", "BARCODE", "BOXES", "U/BOX", "LOOSE", "TOTAL", "EXPIRY", "COST AED", "STOCK VALUE", "ACTIONS"] as const;
const QTY_FIELDS = ["boxes", "unitsPerBox", "looseUnits"] as const;
const SAVE_DEBOUNCE_MS = 600;

const stripGlvPrefix = (value: string) => value.replace(/^\s*GLV-/i, "");
const cleanBarcode = (value: string) => stripGlvPrefix(value.trim()).trim();
const stockValue = (batch: WarehouseBatch) => warehouseUnits(batch) * (batch.costPrice ?? 0);
const money = (fils: number) => `AED ${(fils / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function batchToFormData(batch: WarehouseBatch) {
  const fd = new FormData();
  fd.set("batchId", batch.id);
  fd.set("productId", String(batch.productId));
  fd.set("barcode", cleanBarcode(batch.barcode));
  fd.set("title", batch.title);
  fd.set("image", batch.image);
  fd.set("boxes", String(batch.boxes));
  fd.set("unitsPerBox", String(batch.unitsPerBox));
  fd.set("looseUnits", String(batch.looseUnits));
  fd.set("expiry", batch.expiry);
  fd.set("costPrice", batch.costPrice === null ? "" : String(batch.costPrice / 100));
  return fd;
}

export default function WarehouseInventory({ list, initialBatches, economics, fefoAlerts = true, barcodeQuickScan = true, lowStockAlert = true }: { list: ProductRow[]; initialBatches: WarehouseBatch[]; economics: Record<string, ProductEconomics>; fefoAlerts?: boolean; barcodeQuickScan?: boolean; lowStockAlert?: boolean }) {
  const router = useRouter();
  const [batches, setBatches] = useState<WarehouseBatch[]>(() => initialBatches.map((batch) => ({ ...batch, barcode: cleanBarcode(batch.barcode) })));
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [invoiceText, setInvoiceText] = useState("");
  const [importResult, setImportResult] = useState("");
  const [includeCost, setIncludeCost] = useState(false);
  const [, startTransition] = useTransition();

  const batchesRef = useRef<WarehouseBatch[]>(batches);
  const focusedIdRef = useRef<string | null>(null);
  const dirtyIdsRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<Record<string, number>>({});
  const inFlightRef = useRef<Record<string, number>>({});

  function clearDebounce(id: string) {
    const timer = timersRef.current[id];
    if (timer !== undefined) {
      window.clearTimeout(timer);
      delete timersRef.current[id];
    }
  }

  function persistBatch(id: string) {
    clearDebounce(id);
    if (!dirtyIdsRef.current.has(id)) return;
    const batch = batchesRef.current.find((item) => item.id === id);
    if (!batch) return;
    dirtyIdsRef.current.delete(id);
    inFlightRef.current[id] = (inFlightRef.current[id] ?? 0) + 1;
    void saveWarehouseBatch(batchToFormData(batch)).finally(() => {
      window.setTimeout(() => {
        const remaining = (inFlightRef.current[id] ?? 1) - 1;
        if (remaining <= 0) delete inFlightRef.current[id];
        else inFlightRef.current[id] = remaining;
      }, 0);
    });
  }

  function scheduleSave(id: string) {
    clearDebounce(id);
    timersRef.current[id] = window.setTimeout(() => {
      delete timersRef.current[id];
      persistBatch(id);
    }, SAVE_DEBOUNCE_MS);
  }

  function editBatch(id: string, patch: Partial<WarehouseBatch>) {
    const next = batchesRef.current.map((batch) => (batch.id === id ? { ...batch, ...patch } : batch));
    batchesRef.current = next;
    dirtyIdsRef.current.add(id);
    setBatches(next);
    scheduleSave(id);
  }

  function handleRowFocus(id: string) {
    if (focusedIdRef.current !== id) {
      focusedIdRef.current = id;
      setFocusedId(id);
    }
  }

  function handleFieldBlur(id: string, event: FocusEvent<HTMLInputElement>, draftKey?: string) {
    if (draftKey) {
      setDrafts((current) => {
        if (!(draftKey in current)) return current;
        const next = { ...current };
        delete next[draftKey];
        return next;
      });
    }
    if (event.currentTarget.name === "barcode") {
      const trimmed = cleanBarcode(event.currentTarget.value);
      if (trimmed !== event.currentTarget.value) {
        const next = batchesRef.current.map((batch) => (batch.id === id ? { ...batch, barcode: trimmed } : batch));
        batchesRef.current = next;
        dirtyIdsRef.current.add(id);
        setBatches(next);
      }
    }
    persistBatch(id);
    const nextRowId = (event.relatedTarget as HTMLElement | null)?.closest("tr")?.dataset.batchId ?? null;
    if (nextRowId !== id) {
      focusedIdRef.current = null;
      setFocusedId(null);
    }
  }

  useEffect(() => () => {
    for (const timer of Object.values(timersRef.current)) window.clearTimeout(timer);
    timersRef.current = {};
  }, []);

  useEffect(() => {
    const normalized = initialBatches.map((batch) => ({ ...batch, barcode: cleanBarcode(batch.barcode) }));
    setBatches((current) => {
      if (!current.length) {
        batchesRef.current = normalized;
        return normalized;
      }
      const currentById = new Map(current.map((batch) => [batch.id, batch]));
      const merged = normalized.map((incoming) => {
        const local = currentById.get(incoming.id);
        if (
          local &&
          (focusedIdRef.current === incoming.id ||
            dirtyIdsRef.current.has(incoming.id) ||
            timersRef.current[incoming.id] !== undefined ||
            (inFlightRef.current[incoming.id] ?? 0) > 0)
        ) {
          return local;
        }
        return incoming;
      });
      batchesRef.current = merged;
      return merged;
    });
    const dirty = normalized.filter(
      (batch, index) =>
        Boolean(batch.barcode) &&
        batch.barcode !== initialBatches[index].barcode &&
        focusedIdRef.current !== batch.id &&
        !dirtyIdsRef.current.has(batch.id),
    );
    if (!dirty.length) return;
    void Promise.all(dirty.map((batch) => saveWarehouseBatch(batchToFormData(batch)))).then(() => router.refresh());
  }, [initialBatches, router]);

  const shown = useMemo(
    () =>
      batches.filter(
        (batch) =>
          !query ||
          batch.id === focusedId ||
          `${batch.title} ${batch.barcode}`.toLowerCase().includes(query.toLowerCase()),
      ),
    [batches, query, focusedId],
  );
  const lowCount = batches.filter((batch) => warehouseUnits(batch) <= 10).length;
  const totalStockValue = useMemo(() => batches.reduce((sum, batch) => sum + stockValue(batch), 0), [batches]);

  function importInvoice() {
    const fd = new FormData();
    fd.set("invoiceText", invoiceText);
    startTransition(async () => {
      const result = await importSupplierInvoice(fd);
      setImportResult(`${result.updated} existing rows updated · ${result.created} new rows created · ${result.total} lines parsed`);
      router.refresh();
    });
  }

  function exportCsv() {
    const headers = ["Barcode / SKU", "Product Title", "Boxes", "Units per Box", "Loose Units", "Total Units", "Expiry Date", ...(includeCost ? ["Cost Price AED", "Stock Value AED"] : [])];
    const rows = batches.map((batch) => [batch.barcode, batch.title, batch.boxes, batch.unitsPerBox, batch.looseUnits, warehouseUnits(batch), batch.expiry, ...(includeCost ? [batch.costPrice === null ? "" : (batch.costPrice / 100).toFixed(2), (stockValue(batch) / 100).toFixed(2)] : [])]);
    const csv = "\ufeff" + [headers, ...rows].map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "glova-warehouse-inventory.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl italic text-[#9a5d52]">Full WMS · Warehouse Inventory</h1>
          <p className="mt-1 text-xs text-[#6b5a56]">Unlimited batches · Boxes × units + loose units · FEFO expiry · supplier invoice sync</p>
        </div>
        <div className="rounded-xl border border-[#dfc1b5]/60 bg-white px-4 py-2 text-end shadow-xs">
          <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">Total Warehouse Value</span>
          <strong className="tabular-nums text-sm text-[#2e1520]">{money(totalStockValue)}</strong>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={includeCost} onChange={(event) => setIncludeCost(event.target.checked)} />
            Include Purchase/Cost Prices in Export
          </label>
          <button type="button" onClick={exportCsv} className={btn}>Export Excel (CSV)</button>
        </div>
      </div>

      {lowStockAlert && lowCount > 0 && (
        <div role="alert" className="rounded-xl border border-[#e8c987] bg-[#fbf3dd] px-4 py-3 text-sm font-medium text-[#5b4310]">
          Low-stock alert: {lowCount} batch(es) have 10 or fewer units. Review replenishment.
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-4">
          <h2 className="font-serif text-xl italic text-[#9a5d52]">1 · Pull from Store Products</h2>
          <p className="mt-1 text-xs leading-5 text-[#6b5a56]">Import every catalog product with image, GLV barcode, current stock and cost price. Existing batches are preserved.</p>
          <form action={pullWarehouseProducts} className="mt-3">
            <button className="rounded-full bg-[#2e1520] px-4 py-2 text-xs text-white">Pull from Store Products</button>
          </form>
        </section>
        <section className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-4 xl:col-span-2">
          <h2 className="font-serif text-xl italic text-[#9a5d52]">2 · Smart Supplier Invoice Importer</h2>
          <p className="mt-1 text-xs text-[#6b5a56]">CSV, TXT, TSV or pasted lines: Barcode/SKU, Product Name, Boxes/Qty, Cost, Expiry.</p>
          <textarea value={invoiceText} onChange={(event) => setInvoiceText(event.target.value)} rows={3} placeholder="SKU-001, Peach Serum, 12, 25.00, 2027-08-01" className={`${input} mt-2 w-full`} />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label className={btn}>
              Upload Invoice File
              <input
                type="file"
                accept=".csv,.txt,.tsv"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => setInvoiceText(String(reader.result || ""));
                  reader.readAsText(file);
                  event.target.value = "";
                }}
              />
            </label>
            <button type="button" disabled={!invoiceText.trim()} onClick={importInvoice} className="rounded-full bg-[#2e1520] px-4 py-2 text-xs text-white disabled:opacity-40">Match &amp; Import</button>
          </div>
          {importResult && <p role="status" className="mt-2 text-xs text-[#1d5634]">{importResult}</p>}
        </section>
      </div>

      {barcodeQuickScan && (
        <section className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-4">
          <h2 className="font-serif text-xl italic text-[#9a5d52]">3 · Quick Barcode / Manual Add Row</h2>
          <form action={quickWarehouseAdd} className="mt-3 flex flex-wrap items-end gap-1.5 lg:flex-nowrap xl:gap-2">
            <label className="flex w-32 min-w-0 flex-col gap-1">
              <span className={quickLabel}>BARCODE / SKU</span>
              <input
                name="barcode"
                autoComplete="off"
                onChange={(event) => {
                  const cleaned = cleanBarcode(event.currentTarget.value);
                  if (event.currentTarget.value !== cleaned) event.currentTarget.value = cleaned;
                }}
                placeholder="Scan barcode"
                aria-label="Scan barcode"
                className={`${input} w-32 min-w-0 max-w-full`}
              />
            </label>
            <label className="flex min-w-[150px] flex-1 flex-col gap-1">
              <span className={quickLabel}>PRODUCT TITLE</span>
              <input name="title" required placeholder="Product title" aria-label="Product title" className={`${input} w-full min-w-[150px]`} />
            </label>
            <label className="flex w-36 min-w-0 flex-col gap-1">
              <span className={quickLabel}>CATALOG LINK</span>
              <select
                name="productId"
                aria-label="Catalog link"
                onChange={(event) => {
                  const cost = document.getElementById("quick-cost") as HTMLInputElement | null;
                  const value = economics[Number(event.target.value)]?.costPrice;
                  if (cost) cost.value = value == null ? "" : (value / 100).toFixed(2);
                }}
                className={`${input} w-36 min-w-0 max-w-full truncate`}
              >
                <option value="0">No catalog link</option>
                {list.map((product) => <option key={product.id} value={product.id}>{product.brand} · {product.name}</option>)}
              </select>
            </label>
            <label className="flex w-20 min-w-0 flex-col gap-1">
              <span className={quickLabel}>BOXES</span>
              <input name="boxes" type="number" onWheel={(event) => event.currentTarget.blur()} min="0" placeholder="Boxes" aria-label="Boxes" className={`${input} w-20 min-w-0 max-w-full`} />
            </label>
            <label className="flex w-24 min-w-0 flex-col gap-1">
              <span className={quickLabel}>UNITS/BOX</span>
              <input name="unitsPerBox" type="number" onWheel={(event) => event.currentTarget.blur()} min="1" placeholder="Units/Box" aria-label="Units / Box" className={`${input} w-24 min-w-0 max-w-full`} />
            </label>
            <label className="flex w-20 min-w-0 flex-col gap-1">
              <span className={quickLabel}>LOOSE</span>
              <input name="looseUnits" type="number" onWheel={(event) => event.currentTarget.blur()} min="0" placeholder="Loose" aria-label="Loose" className={`${input} w-20 min-w-0 max-w-full`} />
            </label>
            <label className="flex w-32 min-w-0 flex-col gap-1">
              <span className={quickLabel}>EXPIRY</span>
              <input name="expiry" type="date" aria-label="Expiry date" className={`${input} w-32 min-w-0 max-w-full`} />
            </label>
            <label className="flex w-24 min-w-0 flex-col gap-1">
              <span className={quickLabel}>COST AED</span>
              <input id="quick-cost" name="costPrice" type="number" onWheel={(event) => event.currentTarget.blur()} min="0" step="0.01" placeholder="Cost AED" aria-label="Cost AED" className={`${input} w-24 min-w-0 max-w-full`} />
            </label>
            <button className="shrink-0 whitespace-nowrap rounded-full bg-[#2e1520] px-4 py-1.5 text-xs font-medium text-white">Add / Sync</button>
          </form>
        </section>
      )}

      <section className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-3">
        <div className="flex flex-wrap items-center gap-3 px-1 pb-3">
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search title or barcode…" className={`${input} min-w-52 flex-1`} />
          <span className="text-xs text-[#6b5a56]">{shown.length} of {batches.length} batches</span>
        </div>
        <div className="overflow-x-auto md:overflow-x-hidden">
          <table className="w-full min-w-0 table-auto text-left text-xs">
            <thead className="bg-[#f7f1ee] text-[10px] uppercase tracking-wider text-[#9a5d52]">
              <tr>
                {TABLE_HEADERS.map((label) => <th key={label} className="whitespace-nowrap px-2 py-1.5">{label}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map((batch) => {
                const tone = fefoExpiryTone(batch.expiry, fefoAlerts);
                const costDraftKey = `${batch.id}:costPrice`;
                const costDisplay = costDraftKey in drafts ? drafts[costDraftKey] : batch.costPrice == null ? "" : (batch.costPrice / 100).toFixed(2);
                return (
                  <tr key={batch.id} data-batch-id={batch.id} className={`border-t align-middle ${tone.className}`}>
                    <td className="w-11 px-2 py-1.5">
                      {batch.image ? <img src={batch.image} alt="" className="h-9 w-9 rounded object-contain" /> : <span className="flex h-9 w-9 items-center justify-center rounded bg-[#f7f1ee] text-[9px]">IMG</span>}
                    </td>
                    <td className="w-full px-2 py-1.5">
                      <input
                        name="title"
                        value={batch.title}
                        onFocus={() => handleRowFocus(batch.id)}
                        onChange={(event) => editBatch(batch.id, { title: event.target.value })}
                        onBlur={(event) => handleFieldBlur(batch.id, event)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            event.currentTarget.blur();
                          }
                        }}
                        className={`${input} w-full min-w-0 font-medium`}
                      />
                    </td>
                    <td className="w-40 whitespace-nowrap px-2 py-1.5">
                      <input
                        name="barcode"
                        autoComplete="off"
                        value={batch.barcode}
                        onFocus={() => handleRowFocus(batch.id)}
                        onChange={(event) => editBatch(batch.id, { barcode: stripGlvPrefix(event.target.value) })}
                        onBlur={(event) => handleFieldBlur(batch.id, event)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            const trimmed = cleanBarcode(event.currentTarget.value);
                            if (trimmed !== event.currentTarget.value) {
                              const next = batchesRef.current.map((item) => (item.id === batch.id ? { ...item, barcode: trimmed } : item));
                              batchesRef.current = next;
                              dirtyIdsRef.current.add(batch.id);
                              setBatches(next);
                            }
                            persistBatch(batch.id);
                            const boxesInput = event.currentTarget.closest("tr")?.querySelector<HTMLInputElement>('input[name="boxes"]');
                            if (boxesInput) {
                              boxesInput.focus();
                              boxesInput.select();
                            }
                          }
                        }}
                        className={`${input} w-40 font-mono text-xs text-[#6b5a56]`}
                      />
                    </td>
                    {QTY_FIELDS.map((field) => {
                      const draftKey = `${batch.id}:${field}`;
                      const displayValue = draftKey in drafts ? drafts[draftKey] : String(batch[field]);
                      return (
                        <td key={field} className="w-auto whitespace-nowrap px-2 py-1.5">
                          <input
                            name={field}
                            type="number"
                            onWheel={(event) => event.currentTarget.blur()}
                            min={field === "unitsPerBox" ? 1 : 0}
                            title={field === "looseUnits" ? "Loose individual units outside full boxes" : undefined}
                            value={displayValue}
                            onFocus={() => handleRowFocus(batch.id)}
                            onChange={(event) => {
                              const raw = event.target.value;
                              setDrafts((current) => ({ ...current, [draftKey]: raw }));
                              const parsed = Number(raw);
                              const numeric = raw === "" || !Number.isFinite(parsed)
                                ? (field === "unitsPerBox" ? 1 : 0)
                                : field === "unitsPerBox"
                                  ? Math.max(1, Math.round(parsed))
                                  : Math.max(0, Math.round(parsed));
                              editBatch(batch.id, { [field]: numeric });
                            }}
                            onBlur={(event) => handleFieldBlur(batch.id, event, draftKey)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.preventDefault();
                                event.currentTarget.blur();
                              }
                            }}
                            className={`${input} w-14`}
                          />
                        </td>
                      );
                    })}
                    <td className="w-14 whitespace-nowrap px-2 py-1.5 font-bold">{warehouseUnits(batch)}</td>
                    <td className="w-32 whitespace-nowrap px-2 py-1.5">
                      <input
                        name="expiry"
                        type="date"
                        value={batch.expiry}
                        onFocus={() => handleRowFocus(batch.id)}
                        onChange={(event) => editBatch(batch.id, { expiry: event.target.value })}
                        onBlur={(event) => handleFieldBlur(batch.id, event)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            event.currentTarget.blur();
                          }
                        }}
                        className={`${input} w-28`}
                      />
                      <span className="mt-1 block text-[9px] font-medium">{tone.label}</span>
                    </td>
                    <td className="w-20 whitespace-nowrap px-2 py-1.5">
                      <input
                        name="costPrice"
                        type="number"
                        onWheel={(event) => event.currentTarget.blur()}
                        min="0"
                        step="0.01"
                        value={costDisplay}
                        onFocus={() => handleRowFocus(batch.id)}
                        onChange={(event) => {
                          const raw = event.target.value;
                          setDrafts((current) => ({ ...current, [costDraftKey]: raw }));
                          const parsed = Number(raw);
                          const nextCost = raw === "" || !Number.isFinite(parsed) ? null : Math.max(0, Math.round(parsed * 100));
                          editBatch(batch.id, { costPrice: nextCost });
                        }}
                        onBlur={(event) => handleFieldBlur(batch.id, event, costDraftKey)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            event.currentTarget.blur();
                          }
                        }}
                        className={`${input} w-16`}
                      />
                    </td>
                    <td className="w-28 whitespace-nowrap px-2 py-1.5 font-semibold tabular-nums text-[#2e1520]">{money(stockValue(batch))}</td>
                    <td className="w-14 whitespace-nowrap px-2 py-1.5 text-center">
                      <form action={deleteWarehouseBatch}>
                        <input type="hidden" name="batchId" value={batch.id} />
                        <button aria-label="Delete batch" title="Delete batch" className="text-[#b2453a] underline">×</button>
                      </form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!shown.length && <p className="p-8 text-center text-sm text-[#6b5a56]">No warehouse batches yet. Pull from store products or add a supplier invoice.</p>}
        </div>
      </section>
    </div>
  );
}
