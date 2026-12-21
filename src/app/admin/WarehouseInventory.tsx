"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ProductRow } from "./ProductsManager";
import type { ProductEconomics } from "@/lib/operations";
import type { WarehouseBatch } from "@/lib/warehouse-utils";
import { warehouseUnits, fefoExpiryTone } from "@/lib/warehouse-utils";
import { deleteWarehouseBatch, importSupplierInvoice, pullWarehouseProducts, quickWarehouseAdd, saveWarehouseBatch } from "./actions";

const input = "rounded-lg border border-[#dfc1b5] bg-white px-2 py-1.5 text-xs outline-none focus:border-[#9a5d52]";
const btn = "rounded-full border border-[#9a5d52] px-3 py-1.5 text-xs font-medium text-[#9a5d52] transition hover:bg-[#9a5d52] hover:text-white";
const cleanBarcode = (value: string) => value.replace(/^GLV-/i, "").trim();
const stockValue = (batch: WarehouseBatch) => warehouseUnits(batch) * (batch.costPrice ?? 0);
const money = (fils: number) => `AED ${(fils / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

async function thumbnailBase64(url: string): Promise<string | null> {
  if (!url) return null;
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.crossOrigin = "anonymous";
      const timer = setTimeout(() => reject(new Error("Image load timeout")), 8000);
      element.onload = () => { clearTimeout(timer); resolve(element); };
      element.onerror = () => { clearTimeout(timer); reject(new Error("Image load failed")); };
      element.src = url;
    });
    if (!image.naturalWidth || !image.naturalHeight) return null;
    const size = 64;
    const canvas = document.createElement("canvas");
    canvas.width = size; canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, size, size);
    const scale = Math.min(size / image.naturalWidth, size / image.naturalHeight);
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
    return canvas.toDataURL("image/png").split(",")[1] ?? null;
  } catch {
    return null;
  }
}

export default function WarehouseInventory({ list, initialBatches, economics, fefoAlerts = true, barcodeQuickScan = true, lowStockAlert = true }: { list: ProductRow[]; initialBatches: WarehouseBatch[]; economics: Record<string, ProductEconomics>; fefoAlerts?: boolean; barcodeQuickScan?: boolean; lowStockAlert?: boolean }) {
  const router = useRouter();
  const [batches, setBatches] = useState(initialBatches);
  const [query, setQuery] = useState("");
  const [invoiceText, setInvoiceText] = useState("");
  const [importResult, setImportResult] = useState("");
  const [includeCost, setIncludeCost] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [, startTransition] = useTransition();
  const editingIdRef = useRef<string | null>(null);
  useEffect(() => {
    const normalized = initialBatches.map((batch) => ({ ...batch, barcode: cleanBarcode(batch.barcode) }));
    setBatches((current) => normalized.map((batch) => batch.id === editingIdRef.current ? current.find((item) => item.id === batch.id) ?? batch : batch));
    const dirty = normalized.filter((batch, index) => batch.barcode !== initialBatches[index].barcode);
    if (!dirty.length) return;
    void Promise.all(dirty.map((batch) => {
      const fd = new FormData();
      fd.set("batchId", batch.id); fd.set("productId", String(batch.productId)); fd.set("barcode", batch.barcode);
      fd.set("title", batch.title); fd.set("image", batch.image); fd.set("boxes", String(batch.boxes));
      fd.set("unitsPerBox", String(batch.unitsPerBox)); fd.set("looseUnits", String(batch.looseUnits));
      fd.set("expiry", batch.expiry); fd.set("costPrice", batch.costPrice === null ? "" : String(batch.costPrice / 100));
      return saveWarehouseBatch(fd);
    })).then(() => router.refresh());
  }, [initialBatches, router]);

  const shown = useMemo(() => batches.filter((batch) => !query || `${batch.title} ${batch.barcode}`.toLowerCase().includes(query.toLowerCase())), [batches, query]);
  const lowCount = batches.filter((batch) => warehouseUnits(batch) <= 10).length;
  const totalStockValue = useMemo(() => batches.reduce((sum, batch) => sum + stockValue(batch), 0), [batches]);
  const update = (id: string, patch: Partial<WarehouseBatch>) => setBatches((current) => current.map((batch) => batch.id === id ? { ...batch, ...patch } : batch));
  const save = (form: HTMLFormElement | null) => form?.requestSubmit();
  function importInvoice() {
    const fd = new FormData(); fd.set("invoiceText", invoiceText);
    startTransition(async () => {
      const result = await importSupplierInvoice(fd);
      setImportResult(`${result.updated} existing rows updated · ${result.created} new rows created · ${result.total} lines parsed`);
      router.refresh();
    });
  }
  async function exportExcel() {
    if (exporting) return;
    setExporting(true);
    try {
      const { Workbook } = await import("exceljs");
      const workbook = new Workbook();
      workbook.creator = "Glova Swiss General Trading L.L.C";
      workbook.created = new Date();
      const sheet = workbook.addWorksheet("Warehouse Inventory", { views: [{ state: "frozen", ySplit: 4, showGridLines: false }] });
      sheet.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
      const columns: { header: string; width: number; numFmt?: string }[] = [
        { header: "#", width: 5 },
        { header: "Image", width: 12 },
        { header: "Barcode / EAN", width: 20, numFmt: "@" },
        { header: "Product Title", width: 45 },
        { header: "Boxes", width: 9 },
        { header: "Units / Box", width: 11 },
        { header: "Loose", width: 8 },
        { header: "Total Units", width: 11 },
        { header: "Expiry Date", width: 16 },
        { header: "Expiry Status", width: 16 },
        ...(includeCost ? [{ header: "Unit Cost (AED)", width: 15 }, { header: "Stock Value (AED)", width: 17 }] : []),
      ];
      const lastCol = columns.length;
      sheet.columns = columns.map((column) => ({ width: column.width, style: column.numFmt ? { numFmt: column.numFmt } : undefined }));
      const stamp = new Date().toISOString().slice(0, 10);
      sheet.mergeCells(1, 1, 1, lastCol);
      const banner = sheet.getCell(1, 1);
      banner.value = "Glova Swiss General Trading L.L.C — Warehouse Inventory Report";
      banner.font = { size: 14, bold: true, color: { argb: "FFFFFFFF" } };
      banner.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2E1520" } };
      banner.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      sheet.getRow(1).height = 30;
      sheet.mergeCells(2, 1, 2, lastCol);
      const meta = sheet.getCell(2, 1);
      meta.value = `Export Date: ${stamp} · ${batches.length} batch(es)${includeCost ? ` · Total Warehouse Value: ${money(totalStockValue)}` : ""}`;
      meta.font = { size: 10, italic: true, color: { argb: "FF6B5A56" } };
      meta.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF7F1EE" } };
      meta.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      sheet.getRow(2).height = 20;
      sheet.getRow(3).height = 6;
      const headerRow = sheet.getRow(4);
      headerRow.height = 24;
      columns.forEach((column, index) => {
        const cell = headerRow.getCell(index + 1);
        cell.value = column.header;
        cell.font = { size: 10, bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF9A5D52" } };
        cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
        cell.border = { bottom: { style: "thin", color: { argb: "FFDFC1B5" } } };
      });
      sheet.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: lastCol } };
      const uniqueImages = [...new Set(batches.map((batch) => batch.image).filter(Boolean))];
      const thumbnails = new Map<string, string | null>();
      await Promise.all(uniqueImages.map(async (url) => { thumbnails.set(url, await thumbnailBase64(url)); }));
      let rowIndex = 5;
      for (const [index, batch] of batches.entries()) {
        const row = sheet.getRow(rowIndex);
        row.height = 52;
        const zebra = index % 2 === 1 ? "FFFDF7F4" : "FFFFFFFF";
        for (let col = 1; col <= lastCol; col += 1) {
          const cell = row.getCell(col);
          cell.font = { size: 10, color: { argb: "FF2E1520" } };
          cell.alignment = { vertical: "middle", horizontal: col === 3 || col === 4 ? "left" : col >= 5 && col !== 9 && col !== 10 ? "right" : "center", wrapText: col === 4 };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: zebra } };
          cell.border = { bottom: { style: "hair", color: { argb: "FFE9D8D0" } } };
        }
        row.getCell(1).value = index + 1;
        const barcodeCell = row.getCell(3);
        barcodeCell.value = String(cleanBarcode(batch.barcode));
        barcodeCell.numFmt = "@";
        barcodeCell.font = { name: "Consolas", size: 10, color: { argb: "FF6B5A56" } };
        row.getCell(4).value = batch.title;
        row.getCell(5).value = batch.boxes; row.getCell(5).numFmt = "#,##0";
        row.getCell(6).value = batch.unitsPerBox; row.getCell(6).numFmt = "#,##0";
        row.getCell(7).value = batch.looseUnits; row.getCell(7).numFmt = "#,##0";
        row.getCell(8).value = warehouseUnits(batch); row.getCell(8).numFmt = "#,##0";
        const expiryTime = batch.expiry ? Date.parse(`${batch.expiry}T00:00:00Z`) : NaN;
        const expiryCell = row.getCell(9);
        expiryCell.value = Number.isFinite(expiryTime) ? new Date(expiryTime) : "—";
        expiryCell.numFmt = "yyyy-mm-dd";
        const days = batch.expiry ? Math.floor((Date.parse(`${batch.expiry}T00:00:00`) - Date.now()) / 86400000) : null;
        const status = days === null ? { label: "No expiry", fill: "FFF2F2F2", text: "FF808080" } : days < 90 ? { label: fefoExpiryTone(batch.expiry, true).label, fill: "FFFFC7CE", text: "FF9C0006" } : days <= 240 ? { label: "3–8 months", fill: "FFFCE4D6", text: "FFC55A11" } : { label: "> 8 months", fill: "FFC6EFCE", text: "FF006100" };
        const statusCell = row.getCell(10);
        statusCell.value = status.label;
        statusCell.font = { size: 10, bold: true, color: { argb: status.text } };
        statusCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: status.fill } };
        if (includeCost) {
          const costCell = row.getCell(11);
          costCell.value = batch.costPrice === null ? "—" : batch.costPrice / 100;
          costCell.numFmt = "#,##0.00";
          const valueCell = row.getCell(12);
          valueCell.value = stockValue(batch) / 100;
          valueCell.numFmt = "#,##0.00";
        }
        const base64 = batch.image ? thumbnails.get(batch.image) ?? null : null;
        if (base64) {
          sheet.addImage(workbook.addImage({ base64, extension: "png" }), { tl: { col: 1.08, row: rowIndex - 1 + 0.06 }, ext: { width: 60, height: 60 }, editAs: "oneCell" });
        } else {
          row.getCell(2).value = "—";
        }
        rowIndex += 1;
      }
      const totals = batches.reduce((acc, batch) => ({ boxes: acc.boxes + batch.boxes, units: acc.units + warehouseUnits(batch), value: acc.value + stockValue(batch) }), { boxes: 0, units: 0, value: 0 });
      const totalRow = sheet.getRow(rowIndex);
      totalRow.height = 24;
      sheet.mergeCells(rowIndex, 1, rowIndex, 4);
      for (let col = 1; col <= lastCol; col += 1) {
        const cell = totalRow.getCell(col);
        cell.font = { size: 10, bold: true, color: { argb: "FF2E1520" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF7F1EE" } };
        cell.alignment = { vertical: "middle", horizontal: col === 1 ? "left" : col >= 5 && col !== 9 && col !== 10 ? "right" : "center", indent: col === 1 ? 1 : 0 };
        cell.border = { top: { style: "medium", color: { argb: "FF9A5D52" } } };
      }
      totalRow.getCell(1).value = `GRAND TOTAL · ${batches.length} batch(es)`;
      totalRow.getCell(5).value = totals.boxes; totalRow.getCell(5).numFmt = "#,##0";
      totalRow.getCell(8).value = totals.units; totalRow.getCell(8).numFmt = "#,##0";
      if (includeCost) { totalRow.getCell(12).value = totals.value / 100; totalRow.getCell(12).numFmt = "#,##0.00"; }
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = `glova-warehouse-inventory-${stamp}.xlsx`; anchor.click(); URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  }

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="font-serif text-4xl italic text-[#9a5d52]">Full WMS · Warehouse Inventory</h1><p className="mt-1 text-xs text-[#6b5a56]">Unlimited batches · Boxes × units + loose units · FEFO expiry · supplier invoice sync</p></div><div className="rounded-xl border border-[#dfc1b5]/60 bg-white px-4 py-2 text-end shadow-xs"><span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">Total Warehouse Value</span><strong className="tabular-nums text-sm text-[#2e1520]">{money(totalStockValue)}</strong></div><div className="flex flex-wrap items-center gap-2"><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={includeCost} onChange={(event) => setIncludeCost(event.target.checked)} />Include Purchase/Cost Prices in Export</label><button type="button" disabled={exporting} onClick={() => { void exportExcel(); }} className={`${btn} whitespace-nowrap disabled:opacity-50`}>{exporting ? "Preparing Excel…" : "Export Excel (.xlsx)"}</button></div></div>
    {lowStockAlert && lowCount > 0 && <div role="alert" className="rounded-xl border border-[#e8c987] bg-[#fbf3dd] px-4 py-3 text-sm font-medium text-[#5b4310]">Low-stock alert: {lowCount} batch(es) have 10 or fewer units. Review replenishment.</div>}
    <div className="grid gap-4 xl:grid-cols-3">
      <section className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-4"><h2 className="font-serif text-xl italic text-[#9a5d52]">1 · Pull from Store Products</h2><p className="mt-1 text-xs leading-5 text-[#6b5a56]">Import every catalog product with image, GLV barcode, current stock and cost price. Existing batches are preserved.</p><form action={pullWarehouseProducts} className="mt-3"><button className="rounded-full bg-[#2e1520] px-4 py-2 text-xs text-white">Pull from Store Products</button></form></section>
      <section className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-4 xl:col-span-2"><h2 className="font-serif text-xl italic text-[#9a5d52]">2 · Smart Supplier Invoice Importer</h2><p className="mt-1 text-xs text-[#6b5a56]">CSV, TXT, TSV or pasted lines: Barcode/SKU, Product Name, Boxes/Qty, Cost, Expiry.</p><textarea value={invoiceText} onChange={(event) => setInvoiceText(event.target.value)} rows={3} placeholder="SKU-001, Peach Serum, 12, 25.00, 2027-08-01" className={`${input} mt-2 w-full`} /><div className="mt-2 flex flex-wrap items-center gap-2"><label className={btn}>Upload Invoice File<input type="file" accept=".csv,.txt,.tsv" hidden onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; const reader = new FileReader(); reader.onload = () => setInvoiceText(String(reader.result || "")); reader.readAsText(file); event.target.value = ""; }} /></label><button type="button" disabled={!invoiceText.trim()} onClick={importInvoice} className="rounded-full bg-[#2e1520] px-4 py-2 text-xs text-white disabled:opacity-40">Match & Import</button></div>{importResult && <p role="status" className="mt-2 text-xs text-[#1d5634]">{importResult}</p>}</section>
    </div>
    {barcodeQuickScan && <section className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-4"><h2 className="font-serif text-xl italic text-[#9a5d52]">3 · Quick Barcode / Manual Add Row</h2><form action={quickWarehouseAdd} className="mt-3 flex flex-wrap items-end gap-2 lg:flex-nowrap"><input name="barcode" autoComplete="off" onChange={(event) => { event.currentTarget.value = cleanBarcode(event.target.value); }} placeholder="Scan barcode / SKU" aria-label="Scan barcode / SKU" className={`${input} w-32 min-w-0`} /><input name="title" required placeholder="Product title" className={`${input} flex-1 min-w-[150px]`} /><select name="productId" aria-label="Catalog link" title="Catalog link" onChange={(event) => { const cost = document.getElementById("quick-cost") as HTMLInputElement; const value = economics[Number(event.target.value)]?.costPrice; cost.value = value == null ? "" : (value / 100).toFixed(2); }} className={`${input} w-36 min-w-0`}><option value="0">No catalog link</option>{list.map((product) => <option key={product.id} value={product.id}>{product.brand} · {product.name}</option>)}</select><label className="flex w-20 min-w-0 flex-col gap-1"><span className="text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">BOXES</span><input name="boxes" type="number" onWheel={(event) => event.currentTarget.blur()} min="0" placeholder="Boxes" aria-label="Boxes" className={`${input} w-full`} /></label><label className="flex w-24 min-w-0 flex-col gap-1"><span className="text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">UNITS/BOX</span><input name="unitsPerBox" type="number" onWheel={(event) => event.currentTarget.blur()} min="1" placeholder="Units/Box" aria-label="Units per box" className={`${input} w-full`} /></label><label className="flex w-20 min-w-0 flex-col gap-1"><span className="text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">LOOSE</span><input name="looseUnits" type="number" onWheel={(event) => event.currentTarget.blur()} min="0" placeholder="Loose" aria-label="Loose units" title="Loose individual units outside full boxes" className={`${input} w-full`} /></label><input name="expiry" type="date" aria-label="Expiry date" className={`${input} w-32 min-w-0`} /><label className="flex w-24 min-w-0 flex-col gap-1"><span className="text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">COST AED</span><input id="quick-cost" name="costPrice" type="number" onWheel={(event) => event.currentTarget.blur()} min="0" step="0.01" placeholder="Cost AED" className={`${input} w-full`} /></label><button className="shrink-0 whitespace-nowrap rounded-full bg-[#2e1520] px-4 py-2 text-xs text-white">Add / Sync</button></form></section>}
    <section className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-3"><div className="flex flex-wrap items-center gap-3 px-1 pb-3"><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search title or barcode…" className={`${input} min-w-52 flex-1`} /><span className="text-xs text-[#6b5a56]">{shown.length} of {batches.length} batches</span></div><div className="overflow-x-auto md:overflow-x-hidden"><table className="w-full min-w-0 table-auto text-left text-xs"><thead className="bg-[#f7f1ee] text-[10px] uppercase tracking-wider text-[#9a5d52]"><tr>{["IMG", "PRODUCT TITLE", "BARCODE", "BOXES", "U/BOX", "LOOSE", "TOTAL", "EXPIRY", "COST AED", "STOCK VALUE", "ACTIONS"].map((label) => <th key={label} className="whitespace-nowrap px-2 py-1.5">{label}</th>)}</tr></thead><tbody onFocusCapture={(event) => { editingIdRef.current = (event.target as HTMLElement).closest("tr")?.getAttribute("data-batch-id") ?? null; }} onBlurCapture={() => { editingIdRef.current = null; }}>{shown.map((batch) => {
      const tone = fefoExpiryTone(batch.expiry, fefoAlerts);
      return <tr key={batch.id} data-batch-id={batch.id} className={`border-t align-middle ${tone.className}`}>
        <td className="w-11 px-2 py-1.5">{batch.image ? <img src={batch.image} alt="" className="h-9 w-9 rounded object-contain" /> : <span className="flex h-9 w-9 items-center justify-center rounded bg-[#f7f1ee] text-[9px]">IMG</span>}</td>
        <td className="w-full px-2 py-1.5"><form action={saveWarehouseBatch} id={`batch-${batch.id}`}><input type="hidden" name="batchId" value={batch.id} /><input type="hidden" name="productId" value={batch.productId} /><input type="hidden" name="image" value={batch.image} /><input name="title" value={batch.title} onChange={(event) => update(batch.id, { title: event.target.value })} onBlur={(event) => save(event.currentTarget.form)} className={`${input} w-full min-w-0 font-medium`} /></form></td>
        <td className="w-40 whitespace-nowrap px-2 py-1.5"><input form={`batch-${batch.id}`} name="barcode" autoComplete="off" value={cleanBarcode(batch.barcode)} onChange={(event) => update(batch.id, { barcode: cleanBarcode(event.target.value) })} onKeyDown={(event) => { if (event.key !== "Enter") return; event.preventDefault(); const boxes = event.currentTarget.form?.elements.namedItem("boxes") as HTMLInputElement | null; boxes?.focus(); boxes?.select(); }} onBlur={(event) => save(event.currentTarget.form)} className={`${input} w-40 font-mono text-xs text-[#6b5a56]`} /></td>
        {(["boxes", "unitsPerBox", "looseUnits"] as const).map((field) => <td key={field} className="w-auto whitespace-nowrap px-2 py-1.5"><input form={`batch-${batch.id}`} name={field} type="number" onWheel={(event) => event.currentTarget.blur()} min={field === "unitsPerBox" ? 1 : 0} title={field === "looseUnits" ? "Loose individual units outside full boxes" : undefined} value={batch[field]} onChange={(event) => update(batch.id, { [field]: Number(event.target.value) })} onBlur={(event) => save(event.currentTarget.form)} className={`${input} w-14`} /></td>)}
        <td className="w-14 whitespace-nowrap px-2 py-1.5 font-bold">{warehouseUnits(batch)}</td>
        <td className="w-32 whitespace-nowrap px-2 py-1.5"><input form={`batch-${batch.id}`} name="expiry" type="date" value={batch.expiry} onChange={(event) => update(batch.id, { expiry: event.target.value })} onBlur={(event) => save(event.currentTarget.form)} className={`${input} w-28`} /><span className="mt-1 block text-[9px] font-medium">{tone.label}</span></td>
        <td className="w-20 whitespace-nowrap px-2 py-1.5"><input form={`batch-${batch.id}`} name="costPrice" type="number" onWheel={(event) => event.currentTarget.blur()} min="0" step="0.01" value={batch.costPrice == null ? "" : (batch.costPrice / 100).toFixed(2)} onChange={(event) => update(batch.id, { costPrice: event.target.value === "" ? null : Math.round(Number(event.target.value) * 100) })} onBlur={(event) => save(event.currentTarget.form)} className={`${input} w-16`} /></td>
        <td className="w-28 whitespace-nowrap px-2 py-1.5 font-semibold tabular-nums text-[#2e1520]">{money(stockValue(batch))}</td>
        <td className="w-14 whitespace-nowrap px-2 py-1.5 text-center"><form action={deleteWarehouseBatch}><input type="hidden" name="batchId" value={batch.id} /><button aria-label="Delete batch" title="Delete batch" className="text-[#b2453a] underline">×</button></form></td>
      </tr>;
    })}</tbody></table>{!shown.length && <p className="p-8 text-center text-sm text-[#6b5a56]">No warehouse batches yet. Pull from store products or add a supplier invoice.</p>}</div></section>
  </div>;
}
