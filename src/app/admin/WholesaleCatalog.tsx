"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { WarehouseBatch } from "@/lib/warehouse-utils";
import { warehouseUnits } from "@/lib/warehouse-utils";
import {
  getWholesaleRateCardState,
  saveWholesaleRateCardPatch,
} from "./actions";
import type {
  WholesaleAvailabilityMode,
  WholesaleSyncedItemState,
} from "./actions";

export type WholesaleItem = {
  id: number;
  name: string;
  brand: string;
  size: string;
  image: string;
  price: number;
  stock?: number | null;
  costPrice?: number | null;
  wholesalePrice?: number | null;
  wholesaleMoq?: number | null;
  locked?: boolean;
  barcode?: string;
};

export const COMMERCIAL_TERMS_BANNER =
  "Glova Swiss General Trading L.L.C · Dubai, UAE — Prices in AED · Excludes 5% UAE VAT & International Shipping Outside UAE · Valid for 7 Days";

type ResolvedAvailability = "available" | "limited" | "on_request";

type EnrichedWholesaleRow = {
  id: number;
  name: string;
  brand: string;
  size: string;
  image: string;
  barcode: string;
  locked: boolean;
  warehouseLinked: boolean;
  activeWarehouseUnits: number;
  unitsPerBox: number;
  moqBoxes: number;
  moqTotalUnits: number;
  moqLabel: string;
  costPrice: number | null; // fils
  b2bPrice: number | null; // fils
  boxTotalPrice: number | null; // fils
  marginPct: number | null;
  expiry: string;
  expiryRemainingLabel: string;
  expiryTone: "red" | "amber" | "green" | "none";
  availabilityMode: WholesaleAvailabilityMode;
  autoAvailability: ResolvedAvailability;
  resolvedAvailability: ResolvedAvailability;
  effectiveLimitedQty: number;
  availabilityText: string;
};

const SAVE_DEBOUNCE_MS = 550;

const cleanImageUrl = (value: string) => (value || "").replace(/#wms-(?:hidden|active)$/i, "").trim();
const cleanBarcode = (value: string) => (value || "").trim().replace(/^\s*GLV-/i, "").replace(/[\s-]+/g, "").trim();

function normalizeBarcode(code: string): string {
  const cleaned = (code || "")
    .trim()
    .replace(/^GLV-/i, "")
    .replace(/[\s-]+/g, "")
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();
  if (!cleaned) return "";
  return cleaned.replace(/^0+/, "") || "0";
}

function formatAed(fils: number | null | undefined): string {
  if (fils == null || !Number.isFinite(fils)) return "—";
  return `AED ${(fils / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function parseExpiryYmd(expiry: string): { year: number; month: number; day: number; utc: number } | null {
  const match = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec((expiry || "").trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return { year, month, day, utc };
}

function addUtcMonthsClamped(year: number, monthZeroBased: number, day: number, monthsToAdd: number): number {
  const totalMonths = year * 12 + monthZeroBased + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = totalMonths % 12;
  const maxDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return Date.UTC(targetYear, targetMonth, Math.min(day, maxDay));
}

function getExpiryDetails(expiry: string, referenceDate: Date = new Date()): { label: string; tone: "red" | "amber" | "green" | "none" } {
  const parsed = parseExpiryYmd(expiry);
  if (!parsed) return { label: "No expiry", tone: "none" };

  const todayYear = referenceDate.getFullYear();
  const todayMonth = referenceDate.getMonth() + 1;
  const todayDay = referenceDate.getDate();
  const todayUtc = Date.UTC(todayYear, todayMonth - 1, todayDay);
  const diffDays = Math.round((parsed.utc - todayUtc) / 86400000);

  const tone: "red" | "amber" | "green" = diffDays < 90 ? "red" : diffDays <= 240 ? "amber" : "green";

  if (diffDays < 0) return { label: `Expired (${Math.abs(diffDays)}d ago)`, tone: "red" };
  if (diffDays === 0) return { label: "Expires today", tone: "red" };
  if (diffDays < 30) return { label: `${diffDays}d left`, tone };

  let months = (parsed.year - todayYear) * 12 + (parsed.month - todayMonth);
  while (months > 0 && addUtcMonthsClamped(todayYear, todayMonth - 1, todayDay, months) > parsed.utc) {
    months -= 1;
  }
  if (months < 1) return { label: `${diffDays}d left`, tone };

  const anchorUtc = addUtcMonthsClamped(todayYear, todayMonth - 1, todayDay, months);
  const days = Math.round((parsed.utc - anchorUtc) / 86400000);
  return {
    label: days > 0 ? `${months}m ${days}d left` : `${months}m left`,
    tone,
  };
}

function isBatchHidden(batch: WarehouseBatch & { hidden?: boolean }): boolean {
  if (typeof batch.hidden === "boolean") return batch.hidden;
  return /#wms-hidden$/i.test(batch.image || "");
}

function deriveInitialFromBatches(
  items: WholesaleItem[],
  batches: (WarehouseBatch & { hidden?: boolean })[],
): Record<number, WholesaleSyncedItemState> {
  if (!batches.length) return {};
  const map: Record<number, WholesaleSyncedItemState> = {};

  for (const item of items) {
    const itemBarcodeNorm = normalizeBarcode(item.barcode || String(item.id));
    const lowerName = item.name.trim().toLowerCase();
    const brandedName = item.brand.trim() ? `${item.brand.trim()} · ${item.name.trim()}`.toLowerCase() : "";

    const linked = batches.filter((b) => {
      if (b.productId > 0 && b.productId === item.id) return true;
      const bNorm = normalizeBarcode(b.barcode);
      if (bNorm && bNorm === itemBarcodeNorm) return true;
      const bt = b.title.trim().toLowerCase();
      return Boolean(bt) && (bt === lowerName || (Boolean(brandedName) && bt === brandedName));
    });

    if (!linked.length) continue;
    const active = linked.filter((b) => !isBatchHidden(b));
    const activeUnits = active.reduce((sum, b) => sum + warehouseUnits(b), 0);
    const earliestExp =
      active
        .map((b) => (b.expiry || "").trim())
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b))[0] ||
      linked.map((b) => (b.expiry || "").trim()).find(Boolean) ||
      "";
    const costFromBatch =
      active.find((b) => b.costPrice != null)?.costPrice ??
      linked.find((b) => b.costPrice != null)?.costPrice ??
      item.costPrice ??
      null;
    const ubox =
      active.find((b) => b.unitsPerBox > 1)?.unitsPerBox ??
      active[0]?.unitsPerBox ??
      linked[0]?.unitsPerBox ??
      (item.wholesaleMoq && item.wholesaleMoq > 0 ? item.wholesaleMoq : 1);

    map[item.id] = {
      productId: item.id,
      barcode: cleanBarcode(active[0]?.barcode || linked[0]?.barcode || item.barcode || "") || `GLV-${item.id}`,
      locked: Boolean(item.locked),
      warehouseLinked: true,
      activeWarehouseUnits: activeUnits,
      unitsPerBox: Math.max(1, ubox),
      moqBoxes: 1,
      costPrice: costFromBatch,
      b2bPrice: item.wholesalePrice != null ? item.wholesalePrice : item.price,
      expiry: earliestExp,
      availabilityMode: "auto",
      limitedQty: null,
    };
  }
  return map;
}

/* ------------------------------------------------ Native OpenXML (.xlsx) Rate Card Builder */
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = (crc >>> 8) ^ CRC32_TABLE[(crc ^ bytes[i]) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function compressDeflateRaw(bytes: Uint8Array): Promise<{ data: Uint8Array; method: number }> {
  if (typeof CompressionStream === "undefined" || bytes.length < 128) {
    return { data: bytes, method: 0 };
  }
  try {
    const stream = new CompressionStream("deflate-raw");
    const writer = stream.writable.getWriter();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    void writer.write(copy);
    void writer.close();
    const compressed = new Uint8Array(await new Response(stream.readable).arrayBuffer());
    return compressed.length < bytes.length ? { data: compressed, method: 8 } : { data: bytes, method: 0 };
  } catch {
    return { data: bytes, method: 0 };
  }
}

async function buildZipArchive(entries: { name: string; bytes: Uint8Array; storeOnly?: boolean }[]): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const now = new Date();
  const dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((now.getSeconds() >> 1) & 0x1f);
  const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0x0f) << 5) | (now.getDate() & 0x1f);

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const checksum = crc32(entry.bytes);
    const { data, method } = entry.storeOnly ? { data: entry.bytes, method: 0 } : await compressDeflateRaw(entry.bytes);

    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, method, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, entry.bytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    localParts.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, entry.bytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const output = new Uint8Array(offset + centralSize + eocd.length);
  let cursor = 0;
  for (const part of localParts) { output.set(part, cursor); cursor += part.length; }
  for (const part of centralParts) { output.set(part, cursor); cursor += part.length; }
  output.set(eocd, cursor);
  return output;
}

function escapeXml(value: string): string {
  return value
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function colLetter(colIndexOneBased: number): string {
  let n = colIndexOneBased;
  let result = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

const textCell = (ref: string, style: number, text: string) =>
  `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
const numCell = (ref: string, style: number, value: number) =>
  `<c r="${ref}" s="${style}"><v>${Number.isFinite(value) ? value : 0}</v></c>`;
const emptyCell = (ref: string, style: number) => `<c r="${ref}" s="${style}"/>`;

function isoToExcelSerial(expiry: string): number | null {
  const parsed = parseExpiryYmd(expiry);
  return parsed ? Math.round(parsed.utc / 86400000) + 25569 : null;
}

async function loadThumbnailPng(src: string): Promise<Uint8Array | null> {
  const clean = cleanImageUrl(src);
  if (!clean) return null;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch(clean, { credentials: "same-origin", signal: controller.signal });
    if (!response.ok) return null;
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error("Image decode failed"));
        element.src = objectUrl;
      });
      const size = 96;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, size, size);
      const naturalW = img.naturalWidth || size;
      const naturalH = img.naturalHeight || size;
      const scale = Math.min((size - 8) / naturalW, (size - 8) / naturalH);
      const drawW = Math.max(1, Math.round(naturalW * scale));
      const drawH = Math.max(1, Math.round(naturalH * scale));
      ctx.drawImage(img, Math.round((size - drawW) / 2), Math.round((size - drawH) / 2), drawW, drawH);
      const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!pngBlob) return null;
      return new Uint8Array(await pngBlob.arrayBuffer());
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

function buildWholesaleStylesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="4">
    <numFmt numFmtId="164" formatCode="#,##0"/>
    <numFmt numFmtId="165" formatCode="#,##0.00"/>
    <numFmt numFmtId="166" formatCode="yyyy-mm-dd"/>
    <numFmt numFmtId="167" formatCode="+0.0&quot;%&quot;;-0.0&quot;%&quot;;0.0&quot;%&quot;"/>
  </numFmts>
  <fonts count="11">
    <font><sz val="10"/><color rgb="FF2E1520"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="10"/><color rgb="FF4A2535"/><name val="Calibri"/><family val="2"/></font>
    <font><sz val="9.5"/><color rgb="FF6B5A56"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
    <font><sz val="10"/><color rgb="FF2E1520"/><name val="Consolas"/><family val="3"/></font>
    <font><b/><sz val="10"/><color rgb="FF2E1520"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="10"/><color rgb="FF1E6B3A"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="10"/><color rgb="FF9C5700"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="10"/><color rgb="FF922B21"/><name val="Calibri"/><family val="2"/></font>
    <font><sz val="9.5"/><color rgb="FF8A7975"/><name val="Calibri"/><family val="2"/></font>
  </fonts>
  <fills count="12">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF2E1520"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFDF0EB"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFAF6F4"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF9A5D52"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFD4EFDF"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFDEBD0"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFADBD8"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF3ECE9"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF5E7"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="4">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFE6D3CB"/></left>
      <right style="thin"><color rgb="FFE6D3CB"/></right>
      <top style="thin"><color rgb="FFE6D3CB"/></top>
      <bottom style="thin"><color rgb="FFE6D3CB"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FFB57B70"/></left>
      <right style="thin"><color rgb="FFB57B70"/></right>
      <top style="medium"><color rgb="FF2E1520"/></top>
      <bottom style="medium"><color rgb="FF2E1520"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left/><right/><top/>
      <bottom style="thin"><color rgb="FFDFC1B5"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="24">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="49" fontId="2" fillId="3" borderId="3" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1" wrapText="1"/></xf>
    <xf numFmtId="49" fontId="3" fillId="4" borderId="3" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="49" fontId="4" fillId="5" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="49" fontId="4" fillId="5" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="49" fontId="4" fillId="5" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="49" fontId="10" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="49" fontId="5" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="49" fontId="6" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="49" fontId="0" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="49" fontId="6" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="165" fontId="6" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="49" fontId="7" fillId="7" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="49" fontId="8" fillId="8" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="166" fontId="0" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="49" fontId="9" fillId="9" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="49" fontId="8" fillId="8" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="49" fontId="7" fillId="7" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="49" fontId="10" fillId="10" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="11" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="167" fontId="6" fillId="11" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`;
}

async function generateWholesaleXlsx(
  rows: EnrichedWholesaleRow[],
  options: { includeExpiry: boolean; includeCostAndMargin: boolean },
): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const uniqueImages = Array.from(new Set(rows.map((r) => cleanImageUrl(r.image)).filter(Boolean)));
  const mediaFiles: { fileName: string; bytes: Uint8Array }[] = [];
  const sourceToRelId = new Map<string, string>();

  const loadedPngs = await Promise.all(uniqueImages.map(async (src) => ({ src, png: await loadThumbnailPng(src) })));
  for (const item of loadedPngs) {
    if (!item.png) continue;
    const idx = mediaFiles.length + 1;
    const fileName = `image${idx}.png`;
    mediaFiles.push({ fileName, bytes: item.png });
    sourceToRelId.set(item.src, `rId${idx}`);
  }

  const headerDefs: { title: string; style: number; width: number }[] = [
    { title: "#", style: 4, width: 6 },
    { title: "Image", style: 4, width: 10 },
    { title: "Barcode / SKU", style: 5, width: 19 },
    { title: "Brand", style: 5, width: 16 },
    { title: "Product Title & Size", style: 5, width: 42 },
    { title: "MOQ / Pack", style: 4, width: 18 },
    { title: "B2B Price / Unit (AED)", style: 6, width: 19 },
    { title: "Box Total (AED)", style: 6, width: 18 },
    { title: "Availability", style: 4, width: 22 },
    ...(options.includeExpiry
      ? [
          { title: "Expiry Date", style: 4, width: 15 },
          { title: "Shelf Life", style: 4, width: 17 },
        ]
      : []),
    ...(options.includeCostAndMargin
      ? [
          { title: "Internal Cost (AED)", style: 6, width: 18 },
          { title: "Margin %", style: 6, width: 13 },
        ]
      : []),
  ];

  const colCount = headerDefs.length;
  const lastCol = colLetter(colCount);
  const now = new Date();
  const timestamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

  const rowsXml: string[] = [];

  // Row 1: Executive Title Banner
  const titleText = options.includeCostAndMargin
    ? "Glova Swiss General Trading L.L.C — B2B Wholesale Rate Card [INTERNAL CONFIDENTIAL]"
    : "Glova Swiss General Trading L.L.C — Official B2B Wholesale Rate Card";
  const r1 = [textCell("A1", 1, titleText)];
  for (let c = 2; c <= colCount; c += 1) r1.push(emptyCell(`${colLetter(c)}1`, 1));
  rowsXml.push(`<row r="1" ht="30" customHeight="1">${r1.join("")}</row>`);

  // Row 2: Mandatory Commercial Export Terms Disclaimer Banner
  const r2 = [textCell("A2", 2, COMMERCIAL_TERMS_BANNER)];
  for (let c = 2; c <= colCount; c += 1) r2.push(emptyCell(`${colLetter(c)}2`, 2));
  rowsXml.push(`<row r="2" ht="24" customHeight="1">${r2.join("")}</row>`);

  // Row 3: Export Metadata Row
  const metaSummary = [
    `Quotation Date: ${timestamp}`,
    `Products Listed: ${rows.length}`,
    `Expiry Dates: ${options.includeExpiry ? "Included" : "Excluded"}`,
    options.includeCostAndMargin ? "CONFIDENTIAL: Internal Cost & Margin Included" : "Client-Ready Quotation Sheet",
  ].join("   ·   ");
  const r3 = [textCell("A3", 3, metaSummary)];
  for (let c = 2; c <= colCount; c += 1) r3.push(emptyCell(`${colLetter(c)}3`, 3));
  rowsXml.push(`<row r="3" ht="20" customHeight="1">${r3.join("")}</row>`);

  // Row 4: Spacer
  rowsXml.push(`<row r="4" ht="7" customHeight="1"/>`);

  // Row 5: Column Headers
  const headerCells = headerDefs.map((col, idx) => textCell(`${colLetter(idx + 1)}5`, col.style, col.title));
  rowsXml.push(`<row r="5" ht="26" customHeight="1">${headerCells.join("")}</row>`);

  // Rows 6..N: Product Quotation Rows
  const drawingAnchors: string[] = [];
  const dataStartRow = 6;

  rows.forEach((row, idx) => {
    const rowNum = dataStartRow + idx;
    const cleanImg = cleanImageUrl(row.image);
    const relId = cleanImg ? sourceToRelId.get(cleanImg) : undefined;

    if (relId) {
      drawingAnchors.push(`<xdr:oneCellAnchor>
    <xdr:from><xdr:col>1</xdr:col><xdr:colOff>76200</xdr:colOff><xdr:row>${rowNum - 1}</xdr:row><xdr:rowOff>57150</xdr:rowOff></xdr:from>
    <xdr:ext cx="419100" cy="419100"/>
    <xdr:pic>
      <xdr:nvPicPr>
        <xdr:cNvPr id="${idx + 2}" name="Prod ${idx + 1}"/>
        <xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr>
      </xdr:nvPicPr>
      <xdr:blipFill>
        <a:blip r:embed="${relId}"/>
        <a:stretch><a:fillRect/></a:stretch>
      </xdr:blipFill>
      <xdr:spPr>
        <a:xfrm><a:off x="0" y="0"/><a:ext cx="419100" cy="419100"/></a:xfrm>
        <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
      </xdr:spPr>
    </xdr:pic>
    <xdr:clientData/>
  </xdr:oneCellAnchor>`);
    }

    const titleWithSize = row.size ? `${row.name} (${row.size})` : row.name;
    const availStyle = row.resolvedAvailability === "available" ? 15 : 16;

    const cells: string[] = [
      numCell(`A${rowNum}`, 7, idx + 1),
      relId ? emptyCell(`B${rowNum}`, 8) : textCell(`B${rowNum}`, 8, "—"),
      textCell(`C${rowNum}`, 9, row.barcode || `GLV-${row.id}`),
      textCell(`D${rowNum}`, 10, row.brand || "Glova"),
      textCell(`E${rowNum}`, 11, titleWithSize),
      textCell(`F${rowNum}`, 12, row.moqLabel),
      row.b2bPrice != null
        ? numCell(`G${rowNum}`, 13, Number((row.b2bPrice / 100).toFixed(2)))
        : textCell(`G${rowNum}`, 8, "On Request"),
      row.boxTotalPrice != null
        ? numCell(`H${rowNum}`, 14, Number((row.boxTotalPrice / 100).toFixed(2)))
        : textCell(`H${rowNum}`, 8, "—"),
      textCell(`I${rowNum}`, availStyle, row.availabilityText),
    ];

    let nextColIdx = 10;
    if (options.includeExpiry) {
      const colExp = colLetter(nextColIdx);
      const colLife = colLetter(nextColIdx + 1);
      const serial = row.expiry ? isoToExcelSerial(row.expiry) : null;
      cells.push(
        serial !== null
          ? numCell(`${colExp}${rowNum}`, 17, serial)
          : row.expiry
            ? textCell(`${colExp}${rowNum}`, 17, row.expiry)
            : textCell(`${colExp}${rowNum}`, 21, "—"),
      );
      const lifeStyle =
        row.expiryTone === "red"
          ? 18
          : row.expiryTone === "amber"
            ? 19
            : row.expiryTone === "green"
              ? 20
              : 21;
      cells.push(textCell(`${colLife}${rowNum}`, lifeStyle, row.expiryRemainingLabel));
      nextColIdx += 2;
    }

    if (options.includeCostAndMargin) {
      const colCost = colLetter(nextColIdx);
      const colMargin = colLetter(nextColIdx + 1);
      cells.push(
        row.costPrice != null
          ? numCell(`${colCost}${rowNum}`, 22, Number((row.costPrice / 100).toFixed(2)))
          : textCell(`${colCost}${rowNum}`, 21, "—"),
      );
      cells.push(
        row.marginPct != null
          ? numCell(`${colMargin}${rowNum}`, 23, Number(row.marginPct.toFixed(1)))
          : textCell(`${colMargin}${rowNum}`, 21, "—"),
      );
    }

    rowsXml.push(`<row r="${rowNum}" ht="44" customHeight="1">${cells.join("")}</row>`);
  });

  const lastRowNum = rows.length > 0 ? dataStartRow + rows.length - 1 : 5;
  const colsXml = headerDefs
    .map((col, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${col.width}" customWidth="1"/>`)
    .join("");
  const merges = [
    `<mergeCell ref="A1:${lastCol}1"/>`,
    `<mergeCell ref="A2:${lastCol}2"/>`,
    `<mergeCell ref="A3:${lastCol}3"/>`,
  ];
  const hasDrawings = drawingAnchors.length > 0;
  const ignoredErrorsXml =
    rows.length > 0
      ? `<ignoredErrors><ignoredError sqref="C${dataStartRow}:C${lastRowNum}" numberStoredAsText="1"/></ignoredErrors>`
      : "";

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <dimension ref="A1:${lastCol}${lastRowNum}"/>
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="22"/>
  <cols>${colsXml}</cols>
  <sheetData>${rowsXml.join("")}</sheetData>
  <mergeCells count="${merges.length}">${merges.join("")}</mergeCells>
  <pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
  ${ignoredErrorsXml}
  ${hasDrawings ? `<drawing r:id="rId1"/>` : ""}
</worksheet>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${hasDrawings ? `<Default Extension="png" ContentType="image/png"/>` : ""}
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
  ${hasDrawings ? `<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>` : ""}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/package/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;

  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>Glova Swiss General Trading L.L.C — B2B Wholesale Rate Card</dc:title>
  <dc:creator>Glova Cosmetics B2B Desk</dc:creator>
  <dcterms:created xsi:type="dcterms:W3CDTF">${now.toISOString()}</dcterms:created>
</cp:coreProperties>`;

  const appXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
  <Application>Glova Cosmetics B2B Wholesale ERP</Application>
</Properties>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="B2B Wholesale Rate Card" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const zipEntries: { name: string; bytes: Uint8Array; storeOnly?: boolean }[] = [
    { name: "[Content_Types].xml", bytes: encoder.encode(contentTypesXml) },
    { name: "_rels/.rels", bytes: encoder.encode(rootRelsXml) },
    { name: "docProps/core.xml", bytes: encoder.encode(coreXml) },
    { name: "docProps/app.xml", bytes: encoder.encode(appXml) },
    { name: "xl/workbook.xml", bytes: encoder.encode(workbookXml) },
    { name: "xl/_rels/workbook.xml.rels", bytes: encoder.encode(workbookRelsXml) },
    { name: "xl/styles.xml", bytes: encoder.encode(buildWholesaleStylesXml()) },
    { name: "xl/worksheets/sheet1.xml", bytes: encoder.encode(sheetXml) },
  ];

  if (hasDrawings) {
    const sheetRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>
</Relationships>`;

    const drawingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  ${drawingAnchors.join("\n  ")}
</xdr:wsDr>`;

    const drawingRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${mediaFiles.map((media, idx) => `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${media.fileName}"/>`).join("\n  ")}
</Relationships>`;

    zipEntries.push(
      { name: "xl/worksheets/_rels/sheet1.xml.rels", bytes: encoder.encode(sheetRelsXml) },
      { name: "xl/drawings/drawing1.xml", bytes: encoder.encode(drawingXml) },
      { name: "xl/drawings/_rels/drawing1.xml.rels", bytes: encoder.encode(drawingRelsXml) },
    );

    for (const media of mediaFiles) {
      zipEntries.push({ name: `xl/media/${media.fileName}`, bytes: media.bytes, storeOnly: true });
    }
  }

  return buildZipArchive(zipEntries);
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] || ch);
}

function printWholesaleSheet(
  rows: EnrichedWholesaleRow[],
  options: { includeExpiry: boolean; includeCostAndMargin: boolean },
) {
  const win = window.open("", "_blank", "width=1160,height=860");
  if (!win) return;
  const htmlRows = rows
    .map((row, idx) => {
      const imgCell = row.image
        ? `<img src="${escapeHtml(new URL(cleanImageUrl(row.image), window.location.origin).toString())}" style="width:46px;height:46px;object-fit:contain;border:1px solid #ead7cf;border-radius:6px;padding:2px;background:#fff">`
        : "—";
      return `<tr>
        <td>${idx + 1}</td>
        <td>${imgCell}</td>
        <td><b>${escapeHtml(row.brand || "Glova")}</b><br>${escapeHtml(row.name)}${row.size ? ` <small style="color:#6b5a56">(${escapeHtml(row.size)})</small>` : ""}</td>
        <td style="font-family:monospace">${escapeHtml(row.barcode)}</td>
        <td><b>${escapeHtml(row.moqLabel)}</b></td>
        <td style="text-align:right"><b>${row.b2bPrice != null ? formatAed(row.b2bPrice) : "On Request"}</b></td>
        <td style="text-align:right">${row.boxTotalPrice != null ? formatAed(row.boxTotalPrice) : "—"}</td>
        <td>${escapeHtml(row.availabilityText)}</td>
        ${options.includeExpiry ? `<td>${escapeHtml(row.expiry || "—")}<br><small style="color:#6b5a56">${escapeHtml(row.expiryRemainingLabel)}</small></td>` : ""}
        ${options.includeCostAndMargin ? `<td style="text-align:right;background:#fef5e7">${formatAed(row.costPrice)}</td><td style="text-align:right;background:#fef5e7">${row.marginPct != null ? `${row.marginPct >= 0 ? "+" : ""}${row.marginPct.toFixed(1)}%` : "—"}</td>` : ""}
      </tr>`;
    })
    .join("");

  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Glova B2B Wholesale Rate Card</title>
    <style>
      body{font-family:Arial,sans-serif;color:#2e1520;padding:28px}
      h1{font-family:Georgia,serif;font-style:italic;color:#9a5d52;margin:0;font-size:26px}
      .terms{margin-top:8px;padding:10px 14px;background:#fdf0eb;border:1px solid #dfc1b5;border-radius:8px;font-size:11px;font-weight:bold;color:#4a2535}
      table{width:100%;border-collapse:collapse;margin-top:16px;font-size:11px}
      th,td{padding:8px;border-bottom:1px solid #e6d3cb;text-align:left;vertical-align:middle}
      th{background:#9a5d52;color:#fff;text-transform:uppercase;font-size:9.5px;letter-spacing:.4px}
      @media print{body{padding:8mm}}
    </style></head><body>
    <h1>Glova Swiss General Trading L.L.C — B2B Wholesale Rate Card</h1>
    <div class="terms">${escapeHtml(COMMERCIAL_TERMS_BANNER)}</div>
    <table><thead><tr>
      <th>#</th><th>Img</th><th>Brand & Product</th><th>Barcode / SKU</th><th>MOQ</th><th style="text-align:right">B2B Unit Price</th><th style="text-align:right">Box Total</th><th>Availability</th>
      ${options.includeExpiry ? "<th>Expiry</th>" : ""}
      ${options.includeCostAndMargin ? "<th style='text-align:right'>Cost (AED)</th><th style='text-align:right'>Margin</th>" : ""}
    </tr></thead><tbody>${htmlRows}</tbody></table>
  </body></html>`);
  win.document.close();
  win.focus();
  win.print();
}

function buildEnrichedRows(
  items: WholesaleItem[],
  syncMap: Record<number, WholesaleSyncedItemState>,
): EnrichedWholesaleRow[] {
  return items.map((item) => {
    const synced = syncMap[item.id];
    const activeWarehouseUnits = synced
      ? synced.activeWarehouseUnits
      : Math.max(0, item.stock ?? 0);
    const unitsPerBox = Math.max(
      1,
      synced?.unitsPerBox ?? (item.wholesaleMoq && item.wholesaleMoq > 0 ? item.wholesaleMoq : 1),
    );
    const moqBoxes = Math.max(1, synced?.moqBoxes ?? 1);
    const moqTotalUnits = moqBoxes * unitsPerBox;
    const moqLabel =
      moqBoxes === 1
        ? `1 Box = ${unitsPerBox} pcs`
        : `${moqBoxes} Boxes = ${moqTotalUnits} pcs`;

    const costPrice = synced !== undefined ? synced.costPrice : (item.costPrice ?? null);
    const b2bPrice =
      synced !== undefined
        ? synced.b2bPrice
        : item.wholesalePrice != null
          ? item.wholesalePrice
          : item.price;

    const boxTotalPrice = b2bPrice != null ? b2bPrice * unitsPerBox : null;
    const marginPct =
      b2bPrice != null && b2bPrice > 0 && costPrice != null
        ? ((b2bPrice - costPrice) / b2bPrice) * 100
        : null;

    const expiry = synced?.expiry ?? "";
    const expiryInfo = getExpiryDetails(expiry);

    const autoAvailability: ResolvedAvailability =
      activeWarehouseUnits > unitsPerBox
        ? "available"
        : activeWarehouseUnits > 0
          ? "limited"
          : "on_request";

    const availabilityMode: WholesaleAvailabilityMode = synced?.availabilityMode ?? "auto";
    const resolvedAvailability: ResolvedAvailability =
      availabilityMode === "auto" ? autoAvailability : availabilityMode;

    const effectiveLimitedQty =
      synced?.limitedQty != null
        ? synced.limitedQty
        : activeWarehouseUnits > 0
          ? activeWarehouseUnits
          : unitsPerBox;

    const availabilityText =
      resolvedAvailability === "available"
        ? "Available"
        : resolvedAvailability === "limited"
          ? `Limited Qty (${effectiveLimitedQty} pcs left)`
          : "On Request";

    return {
      id: item.id,
      name: item.name,
      brand: item.brand,
      size: item.size,
      image: cleanImageUrl(item.image),
      barcode: synced?.barcode || cleanBarcode(item.barcode || "") || `GLV-${item.id}`,
      locked: Boolean(synced?.locked ?? item.locked),
      warehouseLinked: Boolean(synced?.warehouseLinked),
      activeWarehouseUnits,
      unitsPerBox,
      moqBoxes,
      moqTotalUnits,
      moqLabel,
      costPrice,
      b2bPrice,
      boxTotalPrice,
      marginPct,
      expiry,
      expiryRemainingLabel: expiryInfo.label,
      expiryTone: expiryInfo.tone,
      availabilityMode,
      autoAvailability,
      resolvedAvailability,
      effectiveLimitedQty,
      availabilityText,
    };
  });
}

/* ------------------------------------------------ Pre-Export Configuration & Confirmation Modal */
function PreExportRateCardModal({
  open,
  onClose,
  rows,
}: {
  open: boolean;
  onClose: () => void;
  rows: EnrichedWholesaleRow[];
}) {
  const [search, setSearch] = useState("");
  const [includeExpiry, setIncludeExpiry] = useState(true);
  const [includeCostAndMargin, setIncludeCostAndMargin] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      setSearch("");
      setIncludeExpiry(true);
      setIncludeCostAndMargin(false);
      const defaults = rows
        .filter((r) => !r.locked && (r.resolvedAvailability === "available" || r.resolvedAvailability === "limited"))
        .map((r) => r.id);
      setSelectedIds(new Set(defaults.length > 0 ? defaults : rows.filter((r) => !r.locked).map((r) => r.id)));
      searchInputRef.current?.focus();
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !exporting) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, rows, exporting, onClose]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      `${r.brand} ${r.name} ${r.barcode} ${r.availabilityText} ${r.expiry}`.toLowerCase().includes(q),
    );
  }, [rows, search]);

  const selectedRows = useMemo(
    () => rows.filter((r) => selectedIds.has(r.id)),
    [rows, selectedIds],
  );

  if (!open) return null;

  function toggleRow(id: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAvailableAndLimited() {
    setSelectedIds(
      new Set(
        filteredRows
          .filter((r) => !r.locked && (r.resolvedAvailability === "available" || r.resolvedAvailability === "limited"))
          .map((r) => r.id),
      ),
    );
  }

  function selectAllFiltered() {
    setSelectedIds(new Set(filteredRows.map((r) => r.id)));
  }

  async function handleConfirmDownload() {
    if (exporting || selectedRows.length === 0) return;
    setExporting(true);
    try {
      const xlsxBytes = await generateWholesaleXlsx(selectedRows, {
        includeExpiry,
        includeCostAndMargin,
      });
      const copy = new Uint8Array(xlsxBytes.byteLength);
      copy.set(xlsxBytes);
      const blob = new Blob([copy], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().slice(0, 10);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = includeCostAndMargin
        ? `glova-b2b-internal-rate-card-${stamp}.xlsx`
        : `glova-b2b-wholesale-rate-card-${stamp}.xlsx`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      onClose();
    } finally {
      setExporting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-xs sm:p-4"
      onClick={() => { if (!exporting) onClose(); }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="b2b-export-modal-title"
        className="flex max-h-[92vh] w-[95vw] max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#dfc1b5] bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#f1e4df] px-5 py-4">
          <div>
            <h2 id="b2b-export-modal-title" className="font-serif text-2xl italic text-[#9a5d52]">
              Export B2B Wholesale Rate Card (.xlsx)
            </h2>
            <p className="mt-0.5 text-xs text-[#6b5a56]">
              Configure exported columns, verify confidentiality guardrails, and select products to quote.
            </p>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={onClose}
            aria-label="Close export modal"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#dfc1b5] text-lg leading-none text-[#2e1520] hover:border-[#9a5d52] disabled:opacity-40"
          >
            ×
          </button>
        </div>

        {/* Filter & Export Toggles */}
        <div className="space-y-2.5 border-b border-[#f1e4df] bg-[#fdfaf8] px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={searchInputRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search brand, product title, barcode, availability…"
              aria-label="Search rate card products"
              className="min-w-[210px] flex-1 rounded-lg border border-[#dfc1b5] bg-white px-3 py-1.5 text-xs outline-none focus:border-[#9a5d52]"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={selectAvailableAndLimited}
                className="rounded-full border border-[#9a5d52] bg-white px-3 py-1 text-[11px] font-semibold text-[#9a5d52] transition hover:bg-[#9a5d52] hover:text-white"
              >
                Available &amp; Limited
              </button>
              <button
                type="button"
                onClick={selectAllFiltered}
                className="rounded-full border border-[#dfc1b5] bg-white px-3 py-1 text-[11px] font-medium text-[#4a2535] transition hover:border-[#9a5d52]"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="rounded-full border border-[#dfc1b5] bg-white px-3 py-1 text-[11px] font-medium text-[#6b5a56] transition hover:border-[#9a5d52]"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#ead7cf] bg-white px-3.5 py-2 text-xs font-medium text-[#2e1520]">
              <input
                type="checkbox"
                checked={includeExpiry}
                onChange={(e) => setIncludeExpiry(e.target.checked)}
                className="h-4 w-4 accent-[#9a5d52]"
              />
              <span>Include Expiry Dates</span>
            </label>

            <label
              className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                includeCostAndMargin
                  ? "border-red-300 bg-red-50 text-red-900"
                  : "border-[#ead7cf] bg-white text-[#2e1520]"
              }`}
            >
              <input
                type="checkbox"
                checked={includeCostAndMargin}
                onChange={(e) => setIncludeCostAndMargin(e.target.checked)}
                className="h-4 w-4 accent-red-700"
              />
              <span>Include Internal Cost &amp; Margin (⚠️ Confidential)</span>
            </label>
          </div>
        </div>

        {/* Product Checklist */}
        <div className="min-h-0 flex-1 divide-y divide-[#f1e4df] overflow-y-auto px-5">
          {filteredRows.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#6b5a56]">No products match your search.</p>
          ) : (
            filteredRows.map((row) => {
              const checked = selectedIds.has(row.id);
              const badgeClass =
                row.resolvedAvailability === "available"
                  ? "border-[#a9d5b7] bg-[#e9f6ee] text-[#1d5634]"
                  : row.resolvedAvailability === "limited"
                    ? "border-[#e8c987] bg-[#fbf3dd] text-[#5b4310]"
                    : "border-amber-300 bg-amber-50 text-amber-800";
              return (
                <label
                  key={row.id}
                  className={`flex cursor-pointer items-center gap-3 py-2.5 transition hover:bg-[#fdfaf8] ${
                    checked ? "bg-[#fdf0eb]/45" : row.locked ? "opacity-60" : ""
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={exporting}
                    onChange={() => toggleRow(row.id)}
                    className="h-4 w-4 shrink-0 accent-[#9a5d52]"
                  />
                  {row.image ? (
                    <img
                      src={row.image}
                      alt={row.name}
                      className="h-10 w-10 min-w-[40px] shrink-0 rounded-lg border border-[#ead7cf] bg-white object-contain p-0.5"
                    />
                  ) : (
                    <span className="flex h-10 w-10 min-w-[40px] shrink-0 items-center justify-center rounded-lg border border-[#ead7cf] bg-white text-[9px] font-semibold text-[#9a5d52]">
                      IMG
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-[#2e1520]">
                        {row.brand ? `${row.brand} · ` : ""}{row.name}
                      </span>
                      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badgeClass}`}>
                        {row.availabilityText}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-[#6b5a56]">
                      MOQ: <strong>{row.moqLabel}</strong>
                      {row.expiry ? ` · Exp: ${row.expiry} (${row.expiryRemainingLabel})` : " · No expiry"}
                    </p>
                  </div>
                  <div className="shrink-0 text-end">
                    <span className="block tabular-nums text-xs font-bold text-[#2e1520]">
                      {row.b2bPrice != null ? `${formatAed(row.b2bPrice)} / pc` : "On Request"}
                    </span>
                    <span className="block tabular-nums text-[10px] text-[#6b5a56]">
                      Box: {formatAed(row.boxTotalPrice)}
                    </span>
                  </div>
                </label>
              );
            })
          )}
        </div>

        {/* Prominent Confirmation Summary Guardrail + Action Buttons */}
        <div className="space-y-3 border-t border-[#f1e4df] bg-[#fdfaf8] px-5 py-3.5">
          <div
            role="status"
            className={`rounded-xl border px-3.5 py-2.5 text-xs ${
              includeCostAndMargin
                ? "border-red-300 bg-red-50 text-red-900"
                : "border-[#a9d5b7] bg-[#e9f6ee] text-[#1d5634]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="font-semibold">
                {includeCostAndMargin
                  ? "⚠️ WARNING: Internal Cost & Margin columns are INCLUDED. Do NOT send to external clients!"
                  : "✓ Safe Client Sheet: Internal costs are HIDDEN."}
              </strong>
              <span className="rounded-full border border-current/25 bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold">
                Expiry Dates: {includeExpiry ? "Included" : "Excluded"}
              </span>
            </div>
            <p className="mt-1 text-[11px] opacity-85">
              Header Terms: {COMMERCIAL_TERMS_BANNER}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[#6b5a56]">
              <strong className="text-[#2e1520]">{selectedRows.length}</strong> of {rows.length} products selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={exporting || selectedRows.length === 0}
                onClick={() => printWholesaleSheet(selectedRows, { includeExpiry, includeCostAndMargin })}
                className="rounded-full border border-[#9a5d52] bg-white px-4 py-2 text-xs font-semibold text-[#9a5d52] transition hover:bg-[#fdf0eb] disabled:opacity-40"
              >
                Print / PDF ({selectedRows.length})
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={onClose}
                className="rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={exporting || selectedRows.length === 0}
                onClick={() => void handleConfirmDownload()}
                className={`inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold text-white shadow-xs transition disabled:opacity-40 ${
                  includeCostAndMargin ? "bg-red-800 hover:bg-red-900" : "bg-[#2e1520] hover:opacity-90"
                }`}
              >
                {exporting && (
                  <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-white/35 border-t-white" aria-hidden="true" />
                )}
                {exporting ? "Generating Excel…" : `Confirm & Download Excel (${selectedRows.length})`}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

/* ------------------------------------------------ Shared Trigger Button (Used in CRM & ProductsManager) */
export function WholesalePrintButton({ items, currency: _currency }: { items: WholesaleItem[]; currency: string }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [syncMap, setSyncMap] = useState<Record<number, WholesaleSyncedItemState>>({});

  function handleOpen() {
    setModalOpen(true);
    void getWholesaleRateCardState()
      .then((data) => setSyncMap(data))
      .catch(() => { /* Fall back to passed items */ });
  }

  const enrichedRows = useMemo(() => buildEnrichedRows(items, syncMap), [items, syncMap]);

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="rounded-full border border-[#9a5d52] bg-white px-4 py-2 text-xs font-medium text-[#9a5d52] transition hover:bg-[#9a5d52] hover:text-white"
      >
        Export Wholesale Excel (.xlsx)
      </button>
      <PreExportRateCardModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        rows={enrichedRows}
      />
    </>
  );
}

/* ------------------------------------------------ Main B2B Wholesale Rate Card Module */
export default function WholesaleCatalog({
  items,
  currency: _currency,
  initialBatches = [],
}: {
  items: WholesaleItem[];
  currency: string;
  initialBatches?: WarehouseBatch[];
}) {
  const [syncMap, setSyncMap] = useState<Record<number, WholesaleSyncedItemState>>(() =>
    deriveInitialFromBatches(items, initialBatches),
  );
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingIds, setSavingIds] = useState<Record<number, boolean>>({});
  const [query, setQuery] = useState("");
  const [brandFilter, setBrandFilter] = useState("all");
  const [availabilityFilter, setAvailabilityFilter] = useState("all");
  const [exportModalOpen, setExportModalOpen] = useState(false);

  const timersRef = useRef<Record<string, number>>({});

  const refreshSyncState = useCallback(async () => {
    try {
      const state = await getWholesaleRateCardState();
      setSyncMap(state);
    } catch {
      /* Preserve existing client state if offline */
    }
  }, []);

  useEffect(() => {
    let active = true;
    getWholesaleRateCardState()
      .then((state) => {
        if (active) setSyncMap(state);
      })
      .catch(() => { /* Keep initial derived state */ });
    return () => {
      active = false;
    };
  }, [items]);

  useEffect(() => () => {
    for (const timer of Object.values(timersRef.current)) {
      window.clearTimeout(timer);
    }
    timersRef.current = {};
  }, []);

  function patchLocalSync(productId: number, baseRow: EnrichedWholesaleRow, patch: Partial<WholesaleSyncedItemState>) {
    setSyncMap((current) => {
      const existing: WholesaleSyncedItemState = current[productId] ?? {
        productId,
        barcode: baseRow.barcode,
        locked: baseRow.locked,
        warehouseLinked: baseRow.warehouseLinked,
        activeWarehouseUnits: baseRow.activeWarehouseUnits,
        unitsPerBox: baseRow.unitsPerBox,
        moqBoxes: baseRow.moqBoxes,
        costPrice: baseRow.costPrice,
        b2bPrice: baseRow.b2bPrice,
        expiry: baseRow.expiry,
        availabilityMode: baseRow.availabilityMode,
        limitedQty: baseRow.effectiveLimitedQty,
      };
      return {
        ...current,
        [productId]: { ...existing, ...patch },
      };
    });
  }

  function schedulePatchSave(
    timerKey: string,
    payload: Parameters<typeof saveWholesaleRateCardPatch>[0],
    immediate = false,
  ) {
    if (timersRef.current[timerKey] !== undefined) {
      window.clearTimeout(timersRef.current[timerKey]);
      delete timersRef.current[timerKey];
    }

    const execute = () => {
      setSavingIds((prev) => ({ ...prev, [payload.productId]: true }));
      void saveWholesaleRateCardPatch(payload).finally(() => {
        setSavingIds((prev) => {
          const next = { ...prev };
          delete next[payload.productId];
          return next;
        });
      });
    };

    if (immediate) {
      execute();
    } else {
      timersRef.current[timerKey] = window.setTimeout(() => {
        delete timersRef.current[timerKey];
        execute();
      }, SAVE_DEBOUNCE_MS);
    }
  }

  function clearDraft(draftKey: string) {
    setDrafts((prev) => {
      if (!(draftKey in prev)) return prev;
      const next = { ...prev };
      delete next[draftKey];
      return next;
    });
  }

  const enrichedRows = useMemo(() => buildEnrichedRows(items, syncMap), [items, syncMap]);
  const brands = useMemo(
    () => [...new Set(enrichedRows.map((r) => r.brand.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [enrichedRows],
  );

  const shownRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enrichedRows.filter((row) => {
      if (brandFilter !== "all" && row.brand.trim() !== brandFilter) return false;
      if (availabilityFilter !== "all" && row.resolvedAvailability !== availabilityFilter) return false;
      if (!q) return true;
      return `${row.brand} ${row.name} ${row.size} ${row.barcode} ${row.availabilityText} ${row.expiry}`.toLowerCase().includes(q);
    });
  }, [enrichedRows, query, brandFilter, availabilityFilter]);

  const stats = useMemo(() => {
    const available = enrichedRows.filter((r) => r.resolvedAvailability === "available").length;
    const limited = enrichedRows.filter((r) => r.resolvedAvailability === "limited").length;
    const onRequest = enrichedRows.filter((r) => r.resolvedAvailability === "on_request").length;
    return { available, limited, onRequest };
  }, [enrichedRows]);

  const cellInput =
    "rounded-lg border border-[#dfc1b5] bg-white px-2 py-1.5 text-xs text-[#2e1520] outline-none transition focus:border-[#9a5d52]";

  function renderMarginBadge(marginPct: number | null) {
    if (marginPct === null || !Number.isFinite(marginPct)) {
      return (
        <span className="inline-flex rounded-full border border-stone-200 bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-500">
          Margin —
        </span>
      );
    }
    const tone =
      marginPct <= 0
        ? "border-red-200 bg-red-50 text-red-800"
        : marginPct < 20
          ? "border-amber-200 bg-amber-50 text-amber-800"
          : "border-[#a9d5b7] bg-[#e9f6ee] text-[#1d5634]";
    return (
      <span className={`inline-flex tabular-nums rounded-full border px-2 py-0.5 text-[10px] font-bold ${tone}`}>
        {marginPct > 0 ? `+${marginPct.toFixed(1)}%` : `${marginPct.toFixed(1)}%`}
      </span>
    );
  }

  function renderAvailabilityBadge(row: EnrichedWholesaleRow) {
    if (row.resolvedAvailability === "available") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-[#a9d5b7] bg-[#e9f6ee] px-2.5 py-0.5 text-[10px] font-semibold text-[#1d5634]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#1d5634]" aria-hidden="true" />
          Available
        </span>
      );
    }
    if (row.resolvedAvailability === "limited") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-[#e8c987] bg-[#fbf3dd] px-2.5 py-0.5 text-[10px] font-semibold text-[#5b4310]">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-600" aria-hidden="true" />
          {row.effectiveLimitedQty} pcs left
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold text-amber-800">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
        On Request
      </span>
    );
  }

  function renderExpiryBadge(row: EnrichedWholesaleRow) {
    const toneClass =
      row.expiryTone === "red"
        ? "border-red-200 bg-red-50 text-red-800"
        : row.expiryTone === "amber"
          ? "border-[#e8c987] bg-[#fbf3dd] text-[#5b4310]"
          : row.expiryTone === "green"
            ? "border-[#a9d5b7] bg-[#e9f6ee] text-[#1d5634]"
            : "border-stone-200 bg-stone-100 text-stone-500";
    return (
      <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${toneClass}`}>
        {row.expiryRemainingLabel}
      </span>
    );
  }

  return (
    <section className="space-y-4 rounded-2xl border border-[#dfc1b5]/60 bg-white p-4 shadow-xs sm:p-5">
      {/* Top Header & Primary Export Action */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl italic text-[#9a5d52] sm:text-4xl">
            B2B Wholesale Rate Card
          </h1>
          <p className="mt-1 text-xs text-[#6b5a56]">
            Live Warehouse-synced Cost, FEFO Expiry, B2B Unit &amp; Box Pricing, Pack MOQ &amp; Stock Availability.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void refreshSyncState()}
            title="Re-sync latest cost, stock, pack sizes, and expiry dates from Warehouse Inventory"
            className="rounded-full border border-[#dfc1b5] bg-[#fdfaf8] px-3.5 py-2 text-xs font-medium text-[#4a2535] transition hover:border-[#9a5d52] hover:bg-[#fdf0eb]"
          >
            ↻ Sync Warehouse
          </button>
          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#2e1520] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:opacity-90"
          >
            Export Wholesale Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* Mandatory Commercial Terms Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dfc1b5] bg-[#fdf0eb] px-4 py-2.5 text-xs font-semibold text-[#4a2535]">
        <span>{COMMERCIAL_TERMS_BANNER}</span>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="rounded-full border border-[#a9d5b7] bg-[#e9f6ee] px-2.5 py-0.5 font-semibold text-[#1d5634]">
            Available: {stats.available}
          </span>
          <span className="rounded-full border border-[#e8c987] bg-[#fbf3dd] px-2.5 py-0.5 font-semibold text-[#5b4310]">
            Limited: {stats.limited}
          </span>
          <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800">
            On Request: {stats.onRequest}
          </span>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search brand, product title, barcode, expiry…"
          aria-label="Search wholesale rate card"
          className={`${cellInput} col-span-2 py-2 md:w-72`}
        />
        <select
          value={brandFilter}
          onChange={(e) => setBrandFilter(e.target.value)}
          aria-label="Filter by brand"
          className={`${cellInput} py-2 md:py-1.5`}
        >
          <option value="all">All Brands</option>
          {brands.map((brand) => (
            <option key={brand} value={brand}>{brand}</option>
          ))}
        </select>
        <select
          value={availabilityFilter}
          onChange={(e) => setAvailabilityFilter(e.target.value)}
          aria-label="Filter by availability"
          className={`${cellInput} py-2 md:py-1.5`}
        >
          <option value="all">All Availability</option>
          <option value="available">Available (&gt; 1 Box)</option>
          <option value="limited">Limited Qty (≤ 1 Box)</option>
          <option value="on_request">On Request (0 Stock)</option>
        </select>
        {(query || brandFilter !== "all" || availabilityFilter !== "all") && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setBrandFilter("all");
              setAvailabilityFilter("all");
            }}
            className="text-xs font-medium text-[#9a5d52] underline underline-offset-4"
          >
            Reset
          </button>
        )}
        <span className="col-span-2 ms-auto text-xs text-[#6b5a56] md:col-auto">
          Showing {shownRows.length} of {enrichedRows.length} products
        </span>
      </div>

      {/* Mobile Touch-Friendly Rate Card List (< md) */}
      <div className="space-y-3 md:hidden">
        {shownRows.length === 0 && (
          <p className="py-10 text-center text-sm text-[#6b5a56]">No wholesale products match.</p>
        )}
        {shownRows.map((row) => {
          const costDraftKey = `${row.id}:cost`;
          const b2bDraftKey = `${row.id}:b2b`;
          const uboxDraftKey = `${row.id}:ubox`;
          const limDraftKey = `${row.id}:lim`;

          const costValue =
            costDraftKey in drafts
              ? drafts[costDraftKey]
              : row.costPrice != null
                ? (row.costPrice / 100).toFixed(2)
                : "";
          const b2bValue =
            b2bDraftKey in drafts
              ? drafts[b2bDraftKey]
              : row.b2bPrice != null
                ? (row.b2bPrice / 100).toFixed(2)
                : "";
          const uboxValue = uboxDraftKey in drafts ? drafts[uboxDraftKey] : String(row.unitsPerBox);
          const limValue = limDraftKey in drafts ? drafts[limDraftKey] : String(row.effectiveLimitedQty);
          const autoTag =
            row.autoAvailability === "available"
              ? "Available"
              : row.autoAvailability === "limited"
                ? `Limited (${row.activeWarehouseUnits} pcs)`
                : "On Request";

          return (
            <article key={row.id} className="space-y-3 rounded-xl border border-[#dfc1b5]/70 bg-white p-3.5 shadow-xs">
              <div className="flex items-start gap-3">
                {row.image ? (
                  <img
                    src={row.image}
                    alt={row.name}
                    className="h-14 w-14 min-w-[56px] shrink-0 rounded-lg border border-[#ead7cf] bg-white object-contain p-1"
                  />
                ) : (
                  <span className="flex h-14 w-14 min-w-[56px] shrink-0 items-center justify-center rounded-lg border border-[#ead7cf] bg-white text-[10px] font-semibold text-[#9a5d52]">
                    IMG
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#9a5d52]">
                      {row.brand || "GLOVA"}
                    </span>
                    {renderAvailabilityBadge(row)}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-xs font-semibold text-[#2e1520]">{row.name}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#6b5a56]">
                    {row.barcode} {row.size ? `· ${row.size}` : ""} · WMS: {row.activeWarehouseUnits} pcs
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="flex items-center justify-between text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">
                    <span>COST (AED)</span>
                    {renderMarginBadge(row.marginPct)}
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Cost AED"
                    value={costValue}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setDrafts((prev) => ({ ...prev, [costDraftKey]: raw }));
                      const parsed = Number(raw);
                      const nextFils = raw === "" || !Number.isFinite(parsed) ? null : Math.max(0, Math.round(parsed * 100));
                      patchLocalSync(row.id, row, { costPrice: nextFils });
                      schedulePatchSave(costDraftKey, { productId: row.id, costPrice: nextFils });
                    }}
                    onBlur={() => clearDraft(costDraftKey)}
                    className={`${cellInput} h-9 w-full tabular-nums`}
                  />
                </label>

                <label className="space-y-1">
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">
                    B2B PRICE (AED)
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="B2B AED"
                    value={b2bValue}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setDrafts((prev) => ({ ...prev, [b2bDraftKey]: raw }));
                      const parsed = Number(raw);
                      const nextFils = raw === "" || !Number.isFinite(parsed) ? null : Math.max(0, Math.round(parsed * 100));
                      patchLocalSync(row.id, row, { b2bPrice: nextFils });
                      schedulePatchSave(b2bDraftKey, { productId: row.id, b2bPrice: nextFils });
                    }}
                    onBlur={() => clearDraft(b2bDraftKey)}
                    className={`${cellInput} h-9 w-full font-semibold tabular-nums`}
                  />
                  <span className="block tabular-nums text-[10px] text-[#6b5a56]">
                    Box Total: <strong>{formatAed(row.boxTotalPrice)}</strong>
                  </span>
                </label>

                <div className="space-y-1">
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">
                    MOQ ({row.moqLabel})
                  </span>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={uboxValue}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setDrafts((prev) => ({ ...prev, [uboxDraftKey]: raw }));
                        const nextUbox = Math.max(1, Math.round(Number(raw) || 1));
                        patchLocalSync(row.id, row, { unitsPerBox: nextUbox });
                        schedulePatchSave(uboxDraftKey, { productId: row.id, unitsPerBox: nextUbox });
                      }}
                      onBlur={() => clearDraft(uboxDraftKey)}
                      aria-label={`Units per box for ${row.name}`}
                      className={`${cellInput} h-9 w-full tabular-nums`}
                    />
                    <span className="shrink-0 text-[10px] text-[#6b5a56]">pcs/box</span>
                  </div>
                </div>

                <label className="space-y-1">
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">
                    EXPIRY DATE
                  </span>
                  <input
                    type="date"
                    value={row.expiry}
                    onChange={(e) => {
                      const nextExp = e.target.value;
                      patchLocalSync(row.id, row, { expiry: nextExp });
                      schedulePatchSave(`${row.id}:exp`, { productId: row.id, expiry: nextExp }, true);
                    }}
                    className={`${cellInput} h-9 w-full text-xs`}
                  />
                  <div>{renderExpiryBadge(row)}</div>
                </label>
              </div>

              <div className="space-y-1.5 border-t border-[#f1e4df] pt-2">
                <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">
                  AVAILABILITY OVERRIDE
                </span>
                <div className="flex items-center gap-2">
                  <select
                    value={row.availabilityMode}
                    onChange={(e) => {
                      const mode = e.target.value as WholesaleAvailabilityMode;
                      const defaultLim =
                        mode === "limited" && row.effectiveLimitedQty <= 0
                          ? Math.max(1, row.activeWarehouseUnits || row.unitsPerBox)
                          : row.effectiveLimitedQty;
                      patchLocalSync(row.id, row, {
                        availabilityMode: mode,
                        limitedQty: mode === "limited" ? defaultLim : row.effectiveLimitedQty,
                      });
                      schedulePatchSave(
                        `${row.id}:avail`,
                        {
                          productId: row.id,
                          availabilityMode: mode,
                          ...(mode === "limited" ? { limitedQty: defaultLim } : {}),
                        },
                        true,
                      );
                    }}
                    className={`${cellInput} h-9 flex-1 text-xs`}
                  >
                    <option value="auto">Auto Sync ({autoTag})</option>
                    <option value="available">Available</option>
                    <option value="limited">Limited Qty (Custom)</option>
                    <option value="on_request">On Request</option>
                  </select>
                  {row.resolvedAvailability === "limited" && (
                    <input
                      type="number"
                      min="1"
                      value={limValue}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setDrafts((prev) => ({ ...prev, [limDraftKey]: raw }));
                        const qty = Math.max(0, Math.round(Number(raw) || 0));
                        patchLocalSync(row.id, row, { availabilityMode: "limited", limitedQty: qty });
                        schedulePatchSave(limDraftKey, { productId: row.id, availabilityMode: "limited", limitedQty: qty });
                      }}
                      onBlur={() => clearDraft(limDraftKey)}
                      aria-label={`Remaining limited units for ${row.name}`}
                      className={`${cellInput} h-9 w-20 text-center font-semibold tabular-nums`}
                    />
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Desktop Sticky B2B Rate Card Table (md: and up) */}
      <div className="hidden max-h-[calc(100dvh-235px)] overflow-auto rounded-xl border border-[#f1e4df] md:block">
        <table className="w-full min-w-[1060px] table-auto text-left text-xs">
          <thead className="sticky top-0 z-20 bg-[#faf6f4] text-[10px] uppercase tracking-wider text-[#9a5d52] shadow-xs">
            <tr>
              <th className="sticky top-0 z-20 bg-[#faf6f4] px-3 py-2.5 font-semibold">PRODUCT</th>
              <th className="sticky top-0 z-20 bg-[#faf6f4] px-2.5 py-2.5 font-semibold">SKU / BARCODE</th>
              <th className="sticky top-0 z-20 bg-[#faf6f4] px-2.5 py-2.5 font-semibold">COST (AED) &amp; MARGIN</th>
              <th className="sticky top-0 z-20 bg-[#faf6f4] px-2.5 py-2.5 font-semibold">B2B PRICE (AED)</th>
              <th className="sticky top-0 z-20 bg-[#faf6f4] px-2.5 py-2.5 font-semibold">AVAILABILITY</th>
              <th className="sticky top-0 z-20 bg-[#faf6f4] px-2.5 py-2.5 font-semibold">MOQ (PACK SIZE)</th>
              <th className="sticky top-0 z-20 bg-[#faf6f4] px-2.5 py-2.5 font-semibold">EXPIRY DATE</th>
            </tr>
          </thead>
          <tbody>
            {shownRows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-sm text-[#6b5a56]">
                  No wholesale products match your current filter.
                </td>
              </tr>
            )}
            {shownRows.map((row) => {
              const costDraftKey = `${row.id}:cost`;
              const b2bDraftKey = `${row.id}:b2b`;
              const moqBoxesDraftKey = `${row.id}:moqBoxes`;
              const uboxDraftKey = `${row.id}:ubox`;
              const limDraftKey = `${row.id}:lim`;

              const costValue =
                costDraftKey in drafts
                  ? drafts[costDraftKey]
                  : row.costPrice != null
                    ? (row.costPrice / 100).toFixed(2)
                    : "";
              const b2bValue =
                b2bDraftKey in drafts
                  ? drafts[b2bDraftKey]
                  : row.b2bPrice != null
                    ? (row.b2bPrice / 100).toFixed(2)
                    : "";
              const moqBoxesValue =
                moqBoxesDraftKey in drafts ? drafts[moqBoxesDraftKey] : String(row.moqBoxes);
              const uboxValue =
                uboxDraftKey in drafts ? drafts[uboxDraftKey] : String(row.unitsPerBox);
              const limValue =
                limDraftKey in drafts ? drafts[limDraftKey] : String(row.effectiveLimitedQty);

              const autoTag =
                row.autoAvailability === "available"
                  ? "Available"
                  : row.autoAvailability === "limited"
                    ? `Limited (${row.activeWarehouseUnits} pcs)`
                    : "On Request";

              return (
                <tr
                  key={row.id}
                  className={`border-t border-[#f1e4df] align-middle transition hover:bg-[#fdfaf8] ${
                    row.locked ? "bg-stone-50/70 opacity-65" : ""
                  }`}
                >
                  {/* 1. Product Image + Brand & Name */}
                  <td className="min-w-[230px] px-3 py-2">
                    <div className="flex items-center gap-2.5">
                      {row.image ? (
                        <img
                          src={row.image}
                          alt={row.name}
                          className="h-12 w-12 min-w-[48px] shrink-0 rounded-lg border border-[#ead7cf] bg-white object-contain p-1"
                        />
                      ) : (
                        <span className="flex h-12 w-12 min-w-[48px] shrink-0 items-center justify-center rounded-lg border border-[#ead7cf] bg-white text-[9px] font-semibold text-[#9a5d52]">
                          IMG
                        </span>
                      )}
                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-[#9a5d52]">
                          {row.brand || "GLOVA"}
                        </span>
                        <p className="line-clamp-2 font-semibold text-[#2e1520]">{row.name}</p>
                        {savingIds[row.id] && (
                          <span className="text-[10px] font-medium text-[#9a5d52]">Saving…</span>
                        )}
                      </div>
                    </div>
                  </td>

                  {/* 2. Barcode / Size / Live WMS Stock */}
                  <td className="whitespace-nowrap px-2.5 py-2">
                    <span className="block font-mono text-xs font-medium text-[#2e1520]">
                      {row.barcode}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-[#6b5a56]">
                      {row.size || `SKU-${row.id}`}
                    </span>
                    <span className="mt-0.5 block tabular-nums text-[10px] font-medium text-[#9a5d52]">
                      WMS Stock: {row.activeWarehouseUnits.toLocaleString("en-US")} pcs
                    </span>
                  </td>

                  {/* 3. Editable Cost (AED) + Live Margin % */}
                  <td className="whitespace-nowrap px-2.5 py-2">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        onWheel={(e) => e.currentTarget.blur()}
                        placeholder="Cost AED"
                        value={costValue}
                        aria-label={`Cost AED for ${row.name}`}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setDrafts((prev) => ({ ...prev, [costDraftKey]: raw }));
                          const parsed = Number(raw);
                          const nextFils =
                            raw === "" || !Number.isFinite(parsed)
                              ? null
                              : Math.max(0, Math.round(parsed * 100));
                          patchLocalSync(row.id, row, { costPrice: nextFils });
                          schedulePatchSave(costDraftKey, { productId: row.id, costPrice: nextFils });
                        }}
                        onBlur={() => clearDraft(costDraftKey)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            e.currentTarget.blur();
                          }
                        }}
                        className={`${cellInput} w-20 tabular-nums`}
                      />
                      {renderMarginBadge(row.marginPct)}
                    </div>
                    <span className="mt-1 block text-[10px] text-[#8a7975]">
                      {row.warehouseLinked ? "Synced w/ Warehouse" : "Internal Cost"}
                    </span>
                  </td>

                  {/* 4. Editable B2B Price (AED) + Auto-Calculated Box Total */}
                  <td className="whitespace-nowrap px-2.5 py-2">
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        onWheel={(e) => e.currentTarget.blur()}
                        placeholder="B2B AED"
                        value={b2bValue}
                        aria-label={`B2B unit price AED for ${row.name}`}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setDrafts((prev) => ({ ...prev, [b2bDraftKey]: raw }));
                          const parsed = Number(raw);
                          const nextFils =
                            raw === "" || !Number.isFinite(parsed)
                              ? null
                              : Math.max(0, Math.round(parsed * 100));
                          patchLocalSync(row.id, row, { b2bPrice: nextFils });
                          schedulePatchSave(b2bDraftKey, { productId: row.id, b2bPrice: nextFils });
                        }}
                        onBlur={() => clearDraft(b2bDraftKey)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            e.currentTarget.blur();
                          }
                        }}
                        className={`${cellInput} w-22 font-semibold tabular-nums`}
                      />
                      <span className="text-[10px] text-[#6b5a56]">/ pc</span>
                    </div>
                    <span className="mt-1 block tabular-nums text-[10px] font-medium text-[#6b5a56]">
                      Box Total: <strong className="text-[#2e1520]">{formatAed(row.boxTotalPrice)}</strong>
                    </span>
                  </td>

                  {/* 5. Warehouse-Synced Availability Dropdown + Custom Limited Qty */}
                  <td className="whitespace-nowrap px-2.5 py-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5">
                        {renderAvailabilityBadge(row)}
                        {row.availabilityMode !== "auto" && (
                          <span className="text-[9px] font-medium text-[#9a5d52]">Manual</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <select
                          value={row.availabilityMode}
                          aria-label={`Availability override for ${row.name}`}
                          onChange={(e) => {
                            const mode = e.target.value as WholesaleAvailabilityMode;
                            const defaultLim =
                              mode === "limited" && row.effectiveLimitedQty <= 0
                                ? Math.max(1, row.activeWarehouseUnits || row.unitsPerBox)
                                : row.effectiveLimitedQty;
                            patchLocalSync(row.id, row, {
                              availabilityMode: mode,
                              limitedQty: mode === "limited" ? defaultLim : row.effectiveLimitedQty,
                            });
                            schedulePatchSave(
                              `${row.id}:avail`,
                              {
                                productId: row.id,
                                availabilityMode: mode,
                                ...(mode === "limited" ? { limitedQty: defaultLim } : {}),
                              },
                              true,
                            );
                          }}
                          className={`${cellInput} w-36 py-1 text-[11px]`}
                        >
                          <option value="auto">Auto ({autoTag})</option>
                          <option value="available">Available</option>
                          <option value="limited">Limited Qty (Custom)</option>
                          <option value="on_request">On Request</option>
                        </select>

                        {row.resolvedAvailability === "limited" && (
                          <input
                            type="number"
                            min="1"
                            step="1"
                            onWheel={(e) => e.currentTarget.blur()}
                            value={limValue}
                            title="Custom remaining units shown for Limited Qty"
                            aria-label={`Limited quantity remaining for ${row.name}`}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setDrafts((prev) => ({ ...prev, [limDraftKey]: raw }));
                              const qty = Math.max(0, Math.round(Number(raw) || 0));
                              patchLocalSync(row.id, row, { availabilityMode: "limited", limitedQty: qty });
                              schedulePatchSave(limDraftKey, {
                                productId: row.id,
                                availabilityMode: "limited",
                                limitedQty: qty,
                              });
                            }}
                            onBlur={() => clearDraft(limDraftKey)}
                            className={`${cellInput} w-14 py-1 text-center font-semibold tabular-nums`}
                          />
                        )}
                      </div>
                    </div>
                  </td>

                  {/* 6. Smart MOQ (1 Box = X pcs) with Inline Pack/Box Settings */}
                  <td className="whitespace-nowrap px-2.5 py-2">
                    <span className="inline-block rounded-md bg-[#fdf0eb] px-2 py-0.5 text-[11px] font-bold text-[#2e1520]">
                      {row.moqLabel}
                    </span>
                    <div className="mt-1 flex items-center gap-1 text-[10px] text-[#6b5a56]">
                      <input
                        type="number"
                        min="1"
                        step="1"
                        onWheel={(e) => e.currentTarget.blur()}
                        value={moqBoxesValue}
                        aria-label={`MOQ boxes for ${row.name}`}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setDrafts((prev) => ({ ...prev, [moqBoxesDraftKey]: raw }));
                          const boxes = Math.max(1, Math.round(Number(raw) || 1));
                          patchLocalSync(row.id, row, { moqBoxes: boxes });
                          schedulePatchSave(moqBoxesDraftKey, { productId: row.id, moqBoxes: boxes });
                        }}
                        onBlur={() => clearDraft(moqBoxesDraftKey)}
                        className={`${cellInput} w-11 px-1.5 py-0.5 text-center tabular-nums text-[11px]`}
                      />
                      <span>Box ×</span>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        onWheel={(e) => e.currentTarget.blur()}
                        value={uboxValue}
                        aria-label={`Units per box for ${row.name}`}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setDrafts((prev) => ({ ...prev, [uboxDraftKey]: raw }));
                          const ubox = Math.max(1, Math.round(Number(raw) || 1));
                          patchLocalSync(row.id, row, { unitsPerBox: ubox });
                          schedulePatchSave(uboxDraftKey, { productId: row.id, unitsPerBox: ubox });
                        }}
                        onBlur={() => clearDraft(uboxDraftKey)}
                        className={`${cellInput} w-13 px-1.5 py-0.5 text-center tabular-nums text-[11px]`}
                      />
                      <span>pcs</span>
                    </div>
                  </td>

                  {/* 7. Warehouse-Synced Expiry Date + Remaining Shelf Life Badge */}
                  <td className="whitespace-nowrap px-2.5 py-2">
                    <input
                      type="date"
                      value={row.expiry}
                      aria-label={`Expiry date for ${row.name}`}
                      onChange={(e) => {
                        const nextExp = e.target.value;
                        patchLocalSync(row.id, row, { expiry: nextExp });
                        schedulePatchSave(`${row.id}:exp`, { productId: row.id, expiry: nextExp }, true);
                      }}
                      className={`${cellInput} w-31 py-1 text-[11px]`}
                    />
                    <div className="mt-1">{renderExpiryBadge(row)}</div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Pre-Export Configuration & Confirmation Guardrail Modal */}
      <PreExportRateCardModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        rows={enrichedRows}
      />
    </section>
  );
}
