"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { FocusEvent, FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { ProductRow } from "./ProductsManager";
import type { ProductEconomics } from "@/lib/operations";
import type { WarehouseBatch } from "@/lib/warehouse-utils";
import { warehouseUnits, fefoExpiryTone } from "@/lib/warehouse-utils";
import { deleteWarehouseBatch, duplicateWarehouseBatch, importSupplierInvoice, saveWarehouseBatch } from "./actions";

type WarehouseBatchRow = WarehouseBatch & { hidden?: boolean };

const input = "rounded-lg border border-[#dfc1b5] bg-white px-2 py-1.5 text-xs outline-none focus:border-[#9a5d52] disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-500";
const quickLabel = "block truncate text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]";
const btn = "rounded-full border border-[#9a5d52] px-3 py-1.5 text-xs font-medium text-[#9a5d52] transition hover:bg-[#9a5d52] hover:text-white disabled:opacity-50";
const TABLE_HEADERS = ["IMG", "PRODUCT TITLE", "BARCODE", "BOXES", "U/BOX", "LOOSE", "TOTAL", "EXPIRY", "COST AED", "STOCK VALUE", "ACTIONS"] as const;
const QTY_FIELDS = ["boxes", "unitsPerBox", "looseUnits"] as const;
const SAVE_DEBOUNCE_MS = 600;
const HIDDEN_MARKER = "#wms-hidden";
const ACTIVE_MARKER = "#wms-active";

const stripGlvPrefix = (value: string) => value.replace(/^\s*GLV-/i, "");
const cleanBarcode = (value: string) => stripGlvPrefix(value.trim()).replace(/[\s-]+/g, "").trim();
const cleanImageUrl = (value: string) => value.replace(/#wms-(?:hidden|active)$/i, "").trim();

function normalizeBarcode(code: string): string {
  const cleaned = code
    .trim()
    .replace(/^GLV-/i, "")
    .replace(/[\s-]+/g, "")
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();
  if (!cleaned) return "";
  return cleaned.replace(/^0+/, "") || "0";
}

function deriveInnerEanFromItf14(code: string): string | null {
  const digits = code.trim().replace(/[\s-]+/g, "");
  if (!/^\d{14}$/.test(digits)) return null;
  if (digits.startsWith("0")) return digits.slice(1);
  const inner12 = digits.slice(1, 13);
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += i % 2 === 0 ? Number(inner12[i]) : Number(inner12[i]) * 3;
  }
  const check = (10 - (sum % 10)) % 10;
  return `${inner12}${check}`;
}

/**
 * DIRECT-FIRST rule: render the image's own URL. Only if the browser refuses it (supplier CDNs such as
 * cdn.mafrservices.com answer with `Cross-Origin-Resource-Policy: same-site`) do we retry ONCE through the
 * server-side /api/image-proxy, and only then fall back to the package placeholder. Proxying everything by
 * default previously broke valid CDN/Supabase thumbnails, so it must stay a fallback, never the default.
 */
const IMAGE_PROXY_PATH = "/api/image-proxy";

function isExternalImageUrl(raw: string): boolean {
  return /^https?:\/\//i.test(raw);
}

function imageProxyUrl(raw: string): string {
  const src = (raw || "").trim();
  if (!src || src.startsWith(IMAGE_PROXY_PATH)) return src;
  if (!isExternalImageUrl(src)) return src;
  return `${IMAGE_PROXY_PATH}?url=${encodeURIComponent(src)}`;
}

function barcodesMatch(a: string, b: string): boolean {
  const normA = normalizeBarcode(a);
  const normB = normalizeBarcode(b);
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  const itfA = deriveInnerEanFromItf14(a);
  if (itfA && normalizeBarcode(itfA) === normB) return true;
  const itfB = deriveInnerEanFromItf14(b);
  if (itfB && normalizeBarcode(itfB) === normA) return true;
  return false;
}

const createClientBatchId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
const stockValue = (batch: WarehouseBatch) => warehouseUnits(batch) * (batch.costPrice ?? 0);
const money = (fils: number) => `AED ${(fils / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const notifyCatalogStockSync = () => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("glova:stock-badge"));
  }
};

function normalizeBatch(raw: WarehouseBatch & { hidden?: boolean }): WarehouseBatchRow {
  const rawImg = raw.image || "";
  const hiddenByMarker = /#wms-hidden$/i.test(rawImg);
  const activeByMarker = /#wms-active$/i.test(rawImg);
  const hidden = typeof raw.hidden === "boolean"
    ? raw.hidden
    : hiddenByMarker
      ? true
      : activeByMarker
        ? false
        : false;
  return {
    ...raw,
    barcode: cleanBarcode(raw.barcode),
    image: cleanImageUrl(rawImg),
    hidden,
  };
}

function findMatchingWarehouseBatch(product: ProductRow, currentBatches: WarehouseBatchRow[]): WarehouseBatchRow | undefined {
  const productExt = product as ProductRow & { barcode?: string; sku?: string };
  const candidateCodes = [String(product.id), productExt.barcode || "", productExt.sku || ""].filter(Boolean);
  const lowerTitle = product.name.trim().toLowerCase();
  return currentBatches.find((batch) => {
    if (batch.productId === product.id) return true;
    if (candidateCodes.some((candidate) => barcodesMatch(batch.barcode, candidate))) return true;
    if (lowerTitle && batch.title.trim().toLowerCase() === lowerTitle) return true;
    return false;
  });
}

function findMatchingStoreProduct(code: string, storeProducts: ProductRow[]): ProductRow | undefined {
  if (!normalizeBarcode(code)) return undefined;
  return storeProducts.find((product) => {
    const productExt = product as ProductRow & { barcode?: string; sku?: string };
    if (barcodesMatch(code, String(product.id))) return true;
    if (productExt.barcode && barcodesMatch(code, productExt.barcode)) return true;
    if (productExt.sku && barcodesMatch(code, productExt.sku)) return true;
    return false;
  });
}

/* ------------------------------------------------ Native OpenXML (.xlsx) Workbook Builder */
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

function textCell(ref: string, style: number, text: string): string {
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
}

function numCell(ref: string, style: number, value: number): string {
  return `<c r="${ref}" s="${style}"><v>${Number.isFinite(value) ? value : 0}</v></c>`;
}

function emptyCell(ref: string, style: number): string {
  return `<c r="${ref}" s="${style}"/>`;
}

function formulaCell(ref: string, style: number, formula: string, cachedValue: number): string {
  return `<c r="${ref}" s="${style}"><f>${formula}</f><v>${Number.isFinite(cachedValue) ? cachedValue : 0}</v></c>`;
}

function parseExpiryYmd(expiry: string): { year: number; month: number; day: number; utc: number } | null {
  const match = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(expiry.trim());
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

function formatExpiryRemaining(expiry: string, referenceDate: Date = new Date()): string {
  const parsed = parseExpiryYmd(expiry);
  if (!parsed) return "No expiry";

  const todayYear = referenceDate.getFullYear();
  const todayMonth = referenceDate.getMonth() + 1;
  const todayDay = referenceDate.getDate();
  const todayUtc = Date.UTC(todayYear, todayMonth - 1, todayDay);
  const diffDays = Math.round((parsed.utc - todayUtc) / 86400000);

  if (diffDays < 0) return `Expired (${Math.abs(diffDays)}d ago)`;
  if (diffDays === 0) return "Expires today";
  if (diffDays < 30) return `${diffDays}d left`;

  let months = (parsed.year - todayYear) * 12 + (parsed.month - todayMonth);
  while (months > 0 && addUtcMonthsClamped(todayYear, todayMonth - 1, todayDay, months) > parsed.utc) {
    months -= 1;
  }
  if (months < 1) return `${diffDays}d left`;

  const anchorUtc = addUtcMonthsClamped(todayYear, todayMonth - 1, todayDay, months);
  const days = Math.round((parsed.utc - anchorUtc) / 86400000);
  return days > 0 ? `${months}m ${days}d left` : `${months}m left`;
}

function isoToExcelSerial(expiry: string): number | null {
  const parsed = parseExpiryYmd(expiry);
  return parsed ? Math.round(parsed.utc / 86400000) + 25569 : null;
}

function fefoExcelStatus(expiry: string, referenceDate: Date = new Date()): { label: string; styleId: number } {
  const parsed = parseExpiryYmd(expiry);
  if (!parsed) return { label: "No expiry", styleId: 17 };
  const label = formatExpiryRemaining(expiry, referenceDate);
  const iso = `${String(parsed.year).padStart(4, "0")}-${String(parsed.month).padStart(2, "0")}-${String(parsed.day).padStart(2, "0")}`;
  const days = Math.floor((Date.parse(`${iso}T00:00:00`) - referenceDate.getTime()) / 86400000);
  if (days < 90) return { label, styleId: 14 };
  if (days <= 240) return { label, styleId: 15 };
  return { label, styleId: 16 };
}

async function loadThumbnailPng(src: string): Promise<Uint8Array | null> {
  if (!src) return null;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(src, { credentials: "same-origin", signal: controller.signal });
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
      const offsetX = Math.round((size - drawW) / 2);
      const offsetY = Math.round((size - drawH) / 2);
      ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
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

function buildStylesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="3">
    <numFmt numFmtId="164" formatCode="#,##0"/>
    <numFmt numFmtId="165" formatCode="#,##0.00"/>
    <numFmt numFmtId="166" formatCode="yyyy-mm-dd"/>
  </numFmts>
  <fonts count="10">
    <font><sz val="10"/><color rgb="FF2E1520"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="10"/><color rgb="FF4A2535"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
    <font><sz val="10"/><color rgb="FF2E1520"/><name val="Consolas"/><family val="3"/></font>
    <font><b/><sz val="10"/><color rgb="FF2E1520"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="10"/><color rgb="FF922B21"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="10"/><color rgb="FF9C5700"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="10"/><color rgb="FF1E6B3A"/><name val="Calibri"/><family val="2"/></font>
    <font><sz val="9"/><color rgb="FF8A7975"/><name val="Calibri"/><family val="2"/></font>
  </fonts>
  <fills count="12">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF2E1520"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFDF0EB"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF9A5D52"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFCF8F6"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFADBD8"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFDEBD0"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFD4EFDF"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF3ECE9"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF4E6E0"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="5">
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
      <left style="thin"><color rgb="FFD9BFB5"/></left>
      <right style="thin"><color rgb="FFD9BFB5"/></right>
      <top style="double"><color rgb="FF9A5D52"/></top>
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
    <xf numFmtId="49" fontId="2" fillId="3" borderId="4" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="49" fontId="3" fillId="4" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="49" fontId="3" fillId="4" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="49" fontId="3" fillId="4" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="49" fontId="9" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="49" fontId="4" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="49" fontId="0" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="5" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="166" fontId="0" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="49" fontId="9" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="49" fontId="6" fillId="7" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="49" fontId="7" fillId="8" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="49" fontId="8" fillId="9" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="49" fontId="9" fillId="10" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="165" fontId="5" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="49" fontId="5" fillId="11" borderId="3" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="164" fontId="5" fillId="11" borderId="3" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="165" fontId="5" fillId="11" borderId="3" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="49" fontId="5" fillId="11" borderId="3" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`;
}

async function generateWarehouseXlsx(batches: WarehouseBatchRow[], products: ProductRow[], includeCost: boolean): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const productImageById = new Map<number, string>(products.map((product) => [product.id, product.image]));
  const resolvedImages = batches.map((batch) => cleanImageUrl(batch.image) || productImageById.get(batch.productId) || "");

  // Fetch & normalize unique product thumbnails to crisp 96x96 PNGs
  const uniqueSources = Array.from(new Set(resolvedImages.filter(Boolean)));
  const mediaFiles: { fileName: string; bytes: Uint8Array }[] = [];
  const sourceToRelId = new Map<string, string>();

  const loadedPngs = await Promise.all(uniqueSources.map(async (src) => ({ src, png: await loadThumbnailPng(src) })));
  for (const item of loadedPngs) {
    if (!item.png) continue;
    const index = mediaFiles.length + 1;
    const fileName = `image${index}.png`;
    mediaFiles.push({ fileName, bytes: item.png });
    sourceToRelId.set(item.src, `rId${index}`);
  }

  const colCount = includeCost ? 12 : 10;
  const lastCol = colLetter(colCount);
  const now = new Date();
  const exportTimestamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

  const totalBoxes = batches.reduce((sum, batch) => sum + Math.max(0, batch.boxes), 0);
  const totalLoose = batches.reduce((sum, batch) => sum + Math.max(0, batch.looseUnits), 0);
  const totalUnits = batches.reduce((sum, batch) => sum + warehouseUnits(batch), 0);
  const totalValuationFils = batches.reduce((sum, batch) => sum + stockValue(batch), 0);

  const subtitleParts = [
    `Export Date: ${exportTimestamp}`,
    `Total Batches: ${batches.length.toLocaleString("en-US")}`,
    `Total Units: ${totalUnits.toLocaleString("en-US")}`,
    ...(includeCost ? [`Total Warehouse Valuation: ${money(totalValuationFils)}`] : []),
  ];

  const rowsXml: string[] = [];

  // Row 1: Styled Title Banner
  const bannerCells = [textCell("A1", 1, "Glova Swiss General Trading L.L.C — Warehouse Inventory Report")];
  for (let c = 2; c <= colCount; c += 1) bannerCells.push(emptyCell(`${colLetter(c)}1`, 1));
  rowsXml.push(`<row r="1" ht="32" customHeight="1">${bannerCells.join("")}</row>`);

  // Row 2: Export Date & Valuation Metadata Banner
  const metaCells = [textCell("A2", 2, subtitleParts.join("   ·   "))];
  for (let c = 2; c <= colCount; c += 1) metaCells.push(emptyCell(`${colLetter(c)}2`, 2));
  rowsXml.push(`<row r="2" ht="22" customHeight="1">${metaCells.join("")}</row>`);

  // Row 3: Compact Spacer Row
  rowsXml.push(`<row r="3" ht="8" customHeight="1"/>`);

  // Row 4: Table Column Headers
  const headerDefs: { title: string; style: number; width: number }[] = [
    { title: "#", style: 3, width: 6 },
    { title: "Image", style: 3, width: 10 },
    { title: "Barcode / EAN", style: 4, width: 20 },
    { title: "Product Title", style: 4, width: 45 },
    { title: "Boxes", style: 5, width: 11 },
    { title: "Units / Box", style: 5, width: 13 },
    { title: "Loose", style: 5, width: 11 },
    { title: "Total Units", style: 5, width: 14 },
    { title: "Expiry Date", style: 3, width: 16 },
    { title: "Expiry Status", style: 3, width: 20 },
    ...(includeCost
      ? [
          { title: "Unit Cost (AED)", style: 5, width: 16 },
          { title: "Stock Value (AED)", style: 5, width: 18 },
        ]
      : []),
  ];
  const headerCells = headerDefs.map((col, idx) => textCell(`${colLetter(idx + 1)}4`, col.style, col.title));
  rowsXml.push(`<row r="4" ht="26" customHeight="1">${headerCells.join("")}</row>`);

  // Rows 5..N: Inventory Batch Rows + Embedded Image Anchors
  const drawingAnchors: string[] = [];
  const dataStartRow = 5;

  batches.forEach((batch, index) => {
    const rowNum = dataStartRow + index;
    const imgSrc = resolvedImages[index];
    const relId = imgSrc ? sourceToRelId.get(imgSrc) : undefined;

    if (relId) {
      drawingAnchors.push(`<xdr:oneCellAnchor>
    <xdr:from><xdr:col>1</xdr:col><xdr:colOff>76200</xdr:colOff><xdr:row>${rowNum - 1}</xdr:row><xdr:rowOff>57150</xdr:rowOff></xdr:from>
    <xdr:ext cx="419100" cy="419100"/>
    <xdr:pic>
      <xdr:nvPicPr>
        <xdr:cNvPr id="${index + 2}" name="Thumb ${index + 1}"/>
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

    const barcodeStr = cleanBarcode(batch.barcode);
    const units = warehouseUnits(batch);
    const serialDate = batch.expiry ? isoToExcelSerial(batch.expiry) : null;
    const fefo = fefoExcelStatus(batch.expiry, now);

    const cells: string[] = [
      numCell(`A${rowNum}`, 6, index + 1),
      relId ? emptyCell(`B${rowNum}`, 7) : textCell(`B${rowNum}`, 7, "—"),
      textCell(`C${rowNum}`, 8, barcodeStr),
      textCell(`D${rowNum}`, 9, batch.title || "Untitled product"),
      numCell(`E${rowNum}`, 10, Math.max(0, batch.boxes)),
      numCell(`F${rowNum}`, 10, Math.max(1, batch.unitsPerBox)),
      numCell(`G${rowNum}`, 10, Math.max(0, batch.looseUnits)),
      numCell(`H${rowNum}`, 11, units),
      serialDate !== null
        ? numCell(`I${rowNum}`, 12, serialDate)
        : batch.expiry
          ? textCell(`I${rowNum}`, 12, batch.expiry)
          : textCell(`I${rowNum}`, 13, "—"),
      textCell(`J${rowNum}`, fefo.styleId, fefo.label),
    ];

    if (includeCost) {
      cells.push(
        batch.costPrice === null
          ? emptyCell(`K${rowNum}`, 18)
          : numCell(`K${rowNum}`, 18, Number((batch.costPrice / 100).toFixed(2))),
      );
      cells.push(numCell(`L${rowNum}`, 19, Number((stockValue(batch) / 100).toFixed(2))));
    }

    rowsXml.push(`<row r="${rowNum}" ht="44" customHeight="1">${cells.join("")}</row>`);
  });

  // Summary / Grand Total Row
  const dataEndRow = dataStartRow + batches.length - 1;
  const totalRow = batches.length > 0 ? dataEndRow + 1 : dataStartRow;
  const hasData = batches.length > 0;

  const summaryCells: string[] = [
    textCell(`A${totalRow}`, 20, `GRAND TOTAL (${batches.length} ${batches.length === 1 ? "Batch" : "Batches"})`),
    emptyCell(`B${totalRow}`, 20),
    emptyCell(`C${totalRow}`, 20),
    emptyCell(`D${totalRow}`, 20),
    hasData ? formulaCell(`E${totalRow}`, 21, `SUM(E${dataStartRow}:E${dataEndRow})`, totalBoxes) : numCell(`E${totalRow}`, 21, 0),
    emptyCell(`F${totalRow}`, 23),
    hasData ? formulaCell(`G${totalRow}`, 21, `SUM(G${dataStartRow}:G${dataEndRow})`, totalLoose) : numCell(`G${totalRow}`, 21, 0),
    hasData ? formulaCell(`H${totalRow}`, 21, `SUM(H${dataStartRow}:H${dataEndRow})`, totalUnits) : numCell(`H${totalRow}`, 21, 0),
    emptyCell(`I${totalRow}`, 23),
    emptyCell(`J${totalRow}`, 23),
  ];

  if (includeCost) {
    summaryCells.push(emptyCell(`K${totalRow}`, 23));
    const totalAed = Number((totalValuationFils / 100).toFixed(2));
    summaryCells.push(
      hasData
        ? formulaCell(`L${totalRow}`, 22, `SUM(L${dataStartRow}:L${dataEndRow})`, totalAed)
        : numCell(`L${totalRow}`, 22, 0),
    );
  }

  rowsXml.push(`<row r="${totalRow}" ht="28" customHeight="1">${summaryCells.join("")}</row>`);

  const colsXml = headerDefs
    .map((col, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${col.width}" customWidth="1"/>`)
    .join("");

  const merges = [
    `<mergeCell ref="A1:${lastCol}1"/>`,
    `<mergeCell ref="A2:${lastCol}2"/>`,
    `<mergeCell ref="A${totalRow}:D${totalRow}"/>`,
  ];

  const hasDrawings = drawingAnchors.length > 0;
  const ignoredErrorsXml = hasData
    ? `<ignoredErrors><ignoredError sqref="C${dataStartRow}:C${dataEndRow}" numberStoredAsText="1"/></ignoredErrors>`
    : "";
  const drawingTagXml = hasDrawings ? `<drawing r:id="rId1"/>` : "";

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <dimension ref="A1:${lastCol}${totalRow}"/>
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="22"/>
  <cols>${colsXml}</cols>
  <sheetData>${rowsXml.join("")}</sheetData>
  <mergeCells count="${merges.length}">${merges.join("")}</mergeCells>
  <pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
  ${ignoredErrorsXml}
  ${drawingTagXml}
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
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;

  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>Glova Swiss General Trading L.L.C — Warehouse Inventory Report</dc:title>
  <dc:creator>Glova Cosmetics WMS</dc:creator>
  <dcterms:created xsi:type="dcterms:W3CDTF">${now.toISOString()}</dcterms:created>
</cp:coreProperties>`;

  const appXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <Application>Glova Cosmetics WMS</Application>
</Properties>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Warehouse Inventory" sheetId="1" r:id="rId1"/>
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
    { name: "xl/styles.xml", bytes: encoder.encode(buildStylesXml()) },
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

function batchToFormData(batch: WarehouseBatchRow, fallbackImage = "") {
  const fd = new FormData();
  const cleanImg = cleanImageUrl(batch.image) || cleanImageUrl(fallbackImage);
  const persistedImage = batch.hidden ? `${cleanImg}${HIDDEN_MARKER}` : cleanImg || ACTIVE_MARKER;
  fd.set("batchId", batch.id);
  fd.set("productId", String(batch.productId));
  fd.set("barcode", cleanBarcode(batch.barcode));
  fd.set("title", batch.title);
  fd.set("image", persistedImage);
  fd.set("boxes", String(batch.boxes));
  fd.set("unitsPerBox", String(batch.unitsPerBox));
  fd.set("looseUnits", String(batch.looseUnits));
  fd.set("expiry", batch.expiry);
  fd.set("costPrice", batch.costPrice === null ? "" : String(batch.costPrice / 100));
  fd.set("hidden", batch.hidden ? "true" : "false");
  return fd;
}

type SortMode = "default" | "stock-desc" | "stock-asc" | "expiry-asc";
type HoverPreview = { src: string; title: string; top: number; left: number };
type LookupStatus = {
  tone: "info" | "success" | "warn";
  message: string;
  googleUrl?: string;
  matchedBatchId?: string;
};

type ScanSheetState = {
  code: string;
  loading: boolean;
  mode: "existing" | "new";
  existingBatchId: string | null;
  productId: number;
  title: string;
  brand: string;
  imageUrl: string;
  currentStock: number;
  sourceLabel: string;
  googleUrl: string;
  boxes: string;
  unitsPerBox: string;
  looseUnits: string;
  expiry: string;
  costAed: string;
};

type DuplicateConfirmState = {
  source: "quickAdd" | "scanSheet";
  scanNext: boolean;
  existingBatch: WarehouseBatchRow;
  incoming: {
    barcode: string;
    productId: number;
    title: string;
    hasExplicitTitle: boolean;
    image: string;
    boxes: number;
    unitsPerBox: number;
    looseUnits: number;
    hasExplicitUnitsPerBox: boolean;
    expiry: string;
    costPrice: number | null;
    fallbackCost: number | null;
  };
};

type DetectedBarcode = { rawValue?: string };
type BrowserBarcodeDetector = {
  detect: (source: ImageBitmapSource) => Promise<DetectedBarcode[]>;
};
type BrowserBarcodeDetectorConstructor = {
  new (options?: { formats?: string[] }): BrowserBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
};

const BARCODE_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"];

function getBarcodeDetectorCtor(): BrowserBarcodeDetectorConstructor | null {
  if (typeof window === "undefined") return null;
  return (window as Window & { BarcodeDetector?: BrowserBarcodeDetectorConstructor }).BarcodeDetector ?? null;
}

async function createBarcodeDetector(DetectorCtor: BrowserBarcodeDetectorConstructor): Promise<BrowserBarcodeDetector> {
  try {
    if (typeof DetectorCtor.getSupportedFormats === "function") {
      const supported = await DetectorCtor.getSupportedFormats();
      const filtered = BARCODE_FORMATS.filter((fmt) => supported.includes(fmt));
      if (filtered.length > 0) {
        return new DetectorCtor({ formats: filtered });
      }
    }
    return new DetectorCtor({ formats: BARCODE_FORMATS });
  } catch {
    return new DetectorCtor();
  }
}

async function decodeBarcodeFromPhoto(file: File): Promise<{ code: string | null; unsupported: boolean }> {
  const DetectorCtor = getBarcodeDetectorCtor();
  if (!DetectorCtor) {
    return { code: null, unsupported: true };
  }
  const detector = await createBarcodeDetector(DetectorCtor);

  const bitmap = await createImageBitmap(file);
  try {
    // Pass 1: Direct full-resolution hardware photo bitmap
    const directHits = await detector.detect(bitmap);
    const directCode = directHits.find((item) => item.rawValue && item.rawValue.trim())?.rawValue?.trim();
    if (directCode) return { code: directCode, unsupported: false };

    // Pass 2: Center barcode region crop upscaled on canvas (helps small K-Beauty EAN-13 labels)
    const w = bitmap.width;
    const h = bitmap.height;
    if (w > 64 && h > 64 && typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      const cropX = Math.round(w * 0.1);
      const cropY = Math.round(h * 0.2);
      const cropW = Math.max(1, Math.round(w * 0.8));
      const cropH = Math.max(1, Math.round(h * 0.6));
      const scale = Math.min(2, 1920 / Math.max(cropW, 1));
      canvas.width = Math.max(1, Math.round(cropW * scale));
      canvas.height = Math.max(1, Math.round(cropH * scale));
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(bitmap, cropX, cropY, cropW, cropH, 0, 0, canvas.width, canvas.height);
        const cropHits = await detector.detect(canvas);
        const cropCode = cropHits.find((item) => item.rawValue && item.rawValue.trim())?.rawValue?.trim();
        if (cropCode) return { code: cropCode, unsupported: false };

        // Pass 3: High-contrast grayscale pass for glossy/metallic cosmetic packaging
        ctx.filter = "grayscale(100%) contrast(175%)";
        ctx.drawImage(bitmap, 0, 0, w, h, 0, 0, canvas.width, canvas.height);
        const contrastHits = await detector.detect(canvas);
        const contrastCode = contrastHits.find((item) => item.rawValue && item.rawValue.trim())?.rawValue?.trim();
        if (contrastCode) return { code: contrastCode, unsupported: false };
      }
    }
    return { code: null, unsupported: false };
  } finally {
    bitmap.close?.();
  }
}

function focusVisibleBatchInput(batchId: string, inputName: string) {
  const candidates = document.querySelectorAll<HTMLInputElement>(`[data-batch-id="${batchId}"] input[name="${inputName}"]`);
  for (const el of candidates) {
    if (el.offsetParent !== null && !el.disabled) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus();
      el.select();
      return;
    }
  }
}

function scrollVisibleBatchIntoView(batchId: string) {
  const candidates = document.querySelectorAll<HTMLElement>(`[data-batch-id="${batchId}"]`);
  for (const el of candidates) {
    if (el.offsetParent !== null) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
  }
}

export default function WarehouseInventory({ list, initialBatches, economics, isGuest = false, fefoAlerts = true, barcodeQuickScan = true, lowStockAlert = true }: { list: ProductRow[]; initialBatches: WarehouseBatch[]; economics: Record<string, ProductEconomics>; /** Guest preview: unit costs, stock valuation & cost exports are redacted. */ isGuest?: boolean; fefoAlerts?: boolean; barcodeQuickScan?: boolean; lowStockAlert?: boolean }) {
  const router = useRouter();
  const [batches, setBatches] = useState<WarehouseBatchRow[]>(() => initialBatches.map((batch) => normalizeBatch(batch)));
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [highlightedBatchId, setHighlightedBatchId] = useState<string | null>(null);
  const [sortSnapshot, setSortSnapshot] = useState<Record<string, { units: number; expiryKey: string }> | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortMode>("default");
  const [brandFilter, setBrandFilter] = useState("all");
  const [invoiceText, setInvoiceText] = useState("");
  const [importResult, setImportResult] = useState("");

  // Quick Barcode / Manual Add Row controlled state + auto-lookup
  const [quickBarcode, setQuickBarcode] = useState("");
  const [quickTitle, setQuickTitle] = useState("");
  const [quickBrand, setQuickBrand] = useState("");
  const [quickImage, setQuickImage] = useState("");
  const [quickProductId, setQuickProductId] = useState("0");
  const [quickBoxes, setQuickBoxes] = useState("");
  const [quickUnitsPerBox, setQuickUnitsPerBox] = useState("");
  const [quickLoose, setQuickLoose] = useState("");
  const [quickExpiry, setQuickExpiry] = useState("");
  const [quickCost, setQuickCost] = useState("");
  const [quickSubmitting, setQuickSubmitting] = useState(false);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupStatus, setLookupStatus] = useState<LookupStatus | null>(null);

  // Camera Barcode Scanner + Photo Decode + Instant Scan Result Sheet state
  const [photoDecoding, setPhotoDecoding] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [liveVideoEnabled, setLiveVideoEnabled] = useState(false);
  const [scannerStatus, setScannerStatus] = useState("");
  const [scannerError, setScannerError] = useState("");
  const [scannerManualCode, setScannerManualCode] = useState("");
  const [scanSheet, setScanSheet] = useState<ScanSheetState | null>(null);
  const [scanSheetSaving, setScanSheetSaving] = useState(false);
  const [duplicateConfirm, setDuplicateConfirm] = useState<DuplicateConfirmState | null>(null);
  const [duplicateBusy, setDuplicateBusy] = useState(false);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerSelected, setPickerSelected] = useState<Set<number>>(() => new Set());
  const [importingPicker, setImportingPicker] = useState(false);
  const [pullFeedback, setPullFeedback] = useState("");
  const [hoverPreview, setHoverPreview] = useState<HoverPreview | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportQuery, setExportQuery] = useState("");
  const [exportSelected, setExportSelected] = useState<Set<string>>(() => new Set());
  const [includeCost, setIncludeCost] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importingInvoice, startTransition] = useTransition();

  const batchesRef = useRef<WarehouseBatchRow[]>(batches);
  const focusedIdRef = useRef<string | null>(null);
  const dirtyIdsRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<Record<string, number>>({});
  const inFlightRef = useRef<Record<string, number>>({});
  const pullTimerRef = useRef<number | undefined>(undefined);
  const highlightTimerRef = useRef<number | undefined>(undefined);
  const [addedToast, setAddedToast] = useState("");
  const addedToastTimerRef = useRef<number | undefined>(undefined);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  /** Incremented by every reset so an in-flight barcode lookup can never re-paint a cleared screen. */
  const lookupEpochRef = useRef(0);
  /** Per-thumbnail load stage: direct URL first, then one proxy retry, then the placeholder. */
  const [imageStages, setImageStages] = useState<Record<string, "proxy" | "failed">>({});
  const pickerSearchRef = useRef<HTMLInputElement | null>(null);
  const exportSearchRef = useRef<HTMLInputElement | null>(null);
  const quickTitleRef = useRef<HTMLInputElement | null>(null);
  const quickBoxesRef = useRef<HTMLInputElement | null>(null);
  const scanNextPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const lastScanOriginRef = useRef<"photo" | "video" | "manual">("photo");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<number | undefined>(undefined);

  const productById = useMemo(() => new Map<number, ProductRow>(list.map((product) => [product.id, product])), [list]);
  const brands = useMemo(() => [...new Set(list.map((product) => product.brand.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [list]);

  const brandOf = useMemo(() => {
    const byLowerName = new Map<string, string>();
    for (const product of list) {
      if (product.brand.trim()) byLowerName.set(product.name.trim().toLowerCase(), product.brand.trim());
    }
    return (batch: WarehouseBatch): string => {
      const linked = productById.get(batch.productId)?.brand?.trim();
      if (linked) return linked;
      const lowerTitle = batch.title.trim().toLowerCase();
      const byTitle = byLowerName.get(lowerTitle);
      if (byTitle) return byTitle;
      for (const knownBrand of brands) {
        if (lowerTitle.startsWith(knownBrand.toLowerCase())) return knownBrand;
      }
      return "";
    };
  }, [list, productById, brands]);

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
    const fallbackImage = productById.get(batch.productId)?.image || "";
    inFlightRef.current[id] = (inFlightRef.current[id] ?? 0) + 1;
    void saveWarehouseBatch(batchToFormData(batch, fallbackImage)).finally(() => {
      notifyCatalogStockSync();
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

  function editBatch(id: string, patch: Partial<WarehouseBatchRow>) {
    const target = batchesRef.current.find((batch) => batch.id === id);
    if (!target) return;
    if (target.hidden && !("hidden" in patch)) return;
    const next = batchesRef.current.map((batch) => (batch.id === id ? { ...batch, ...patch } : batch));
    batchesRef.current = next;
    dirtyIdsRef.current.add(id);
    setBatches(next);
    scheduleSave(id);
  }

  function handleToggleHidden(id: string) {
    clearDebounce(id);
    if (focusedIdRef.current === id) {
      focusedIdRef.current = null;
      setFocusedId(null);
      setSortSnapshot(null);
    }
    setDrafts((current) => {
      const prefix = `${id}:`;
      if (!Object.keys(current).some((key) => key.startsWith(prefix))) return current;
      const cleaned: Record<string, string> = {};
      for (const [key, val] of Object.entries(current)) {
        if (!key.startsWith(prefix)) cleaned[key] = val;
      }
      return cleaned;
    });
    const next = batchesRef.current.map((batch) =>
      batch.id === id ? { ...batch, hidden: !batch.hidden } : batch,
    );
    batchesRef.current = next;
    dirtyIdsRef.current.add(id);
    setBatches(next);
    persistBatch(id);
  }

  function handleRowFocus(id: string) {
    if (focusedIdRef.current === null) {
      setSortSnapshot(
        Object.fromEntries(
          batchesRef.current.map((batch) => [
            batch.id,
            { units: warehouseUnits(batch), expiryKey: batch.expiry || "9999-99-99" },
          ]),
        ),
      );
    }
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
    const nextRowId = (event.relatedTarget as HTMLElement | null)?.closest("[data-batch-id]")?.getAttribute("data-batch-id") ?? null;
    if (nextRowId !== id) {
      focusedIdRef.current = nextRowId;
      setFocusedId(nextRowId);
      if (nextRowId === null) {
        setSortSnapshot(null);
      }
    }
  }

  function applyServerBatches(serverBatches: WarehouseBatch[]) {
    const normalized = serverBatches.map((batch) => normalizeBatch(batch));
    const currentById = new Map(batchesRef.current.map((batch) => [batch.id, batch]));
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
    setBatches(merged);
  }

  const pickerItems = useMemo(
    () =>
      list.map((product) => {
        const matchedBatch = findMatchingWarehouseBatch(product, batches);
        const rawBarcode = cleanBarcode(matchedBatch?.barcode || String(product.id)) || String(product.id);
        const costPrice = economics[product.id]?.costPrice ?? product.costPrice ?? matchedBatch?.costPrice ?? null;
        return {
          product,
          rawBarcode,
          costPrice,
          inWarehouse: Boolean(matchedBatch),
        };
      }),
    [list, batches, economics],
  );

  const filteredPickerItems = useMemo(() => {
    const wanted = pickerQuery.trim().toLowerCase();
    if (!wanted) return pickerItems;
    const tokens = wanted.split(/\s+/).filter(Boolean);
    return pickerItems.filter((item) => {
      const haystack = `${item.product.name} ${item.product.nameAr} ${item.product.brand} ${item.product.category} ${item.rawBarcode}`.toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }, [pickerItems, pickerQuery]);

  const newAvailableCount = useMemo(() => pickerItems.filter((item) => !item.inWarehouse).length, [pickerItems]);

  function openStorePicker() {
    setHoverPreview(null);
    setPickerQuery("");
    setPickerSelected(new Set());
    setPickerOpen(true);
  }

  function closeStorePicker() {
    if (importingPicker) return;
    setPickerOpen(false);
  }

  function togglePickerProduct(productId: number) {
    setPickerSelected((current) => {
      const next = new Set(current);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  }

  function selectNewOnly() {
    const next = new Set<number>();
    for (const item of filteredPickerItems) {
      if (!item.inWarehouse) next.add(item.product.id);
    }
    setPickerSelected(next);
  }

  function selectAllPicker() {
    const next = new Set<number>();
    for (const item of filteredPickerItems) {
      next.add(item.product.id);
    }
    setPickerSelected(next);
  }

  function clearPickerSelection() {
    setPickerSelected(new Set());
  }

  async function handleImportSelectedProducts() {
    if (importingPicker || pickerSelected.size === 0) return;
    const selectedItems = pickerItems.filter((item) => pickerSelected.has(item.product.id));
    if (!selectedItems.length) return;

    setImportingPicker(true);
    setPullFeedback("");
    window.clearTimeout(pullTimerRef.current);

    const createdBatches: WarehouseBatchRow[] = selectedItems.map((item) => ({
      id: createClientBatchId(),
      productId: item.product.id,
      barcode: item.rawBarcode,
      title: item.product.name,
      image: cleanImageUrl(item.product.image || ""),
      boxes: 0,
      unitsPerBox: 1,
      looseUnits: item.inWarehouse ? 0 : Math.max(0, item.product.stock ?? 0),
      expiry: "",
      costPrice: item.costPrice,
      hidden: false,
    }));

    for (const batch of createdBatches) {
      inFlightRef.current[batch.id] = (inFlightRef.current[batch.id] ?? 0) + 1;
    }

    const next = [...batchesRef.current, ...createdBatches];
    batchesRef.current = next;
    setBatches(next);

    try {
      for (const batch of createdBatches) {
        await saveWarehouseBatch(batchToFormData(batch));
      }
      const importedCount = createdBatches.length;
      setPickerOpen(false);
      setPickerSelected(new Set());
      setPickerQuery("");
      setPullFeedback(`✓ Imported ${importedCount} selected ${importedCount === 1 ? "product" : "products"}`);
      pullTimerRef.current = window.setTimeout(() => setPullFeedback(""), 4000);
      router.refresh();
    } finally {
      for (const batch of createdBatches) {
        window.setTimeout(() => {
          const remaining = (inFlightRef.current[batch.id] ?? 1) - 1;
          if (remaining <= 0) delete inFlightRef.current[batch.id];
          else inFlightRef.current[batch.id] = remaining;
        }, 0);
      }
      setImportingPicker(false);
    }
  }

  function showZoomPreview(anchor: HTMLElement, src: string, title: string) {
    const rect = anchor.getBoundingClientRect();
    const previewSize = 180;
    const gap = 12;
    const fitsRight = rect.right + gap + previewSize <= window.innerWidth - 12;
    const left = fitsRight ? rect.right + gap : Math.max(12, rect.left - gap - previewSize);
    const top = Math.max(
      12,
      Math.min(window.innerHeight - previewSize - 12, Math.round(rect.top + rect.height / 2 - previewSize / 2)),
    );
    setHoverPreview({ src, title, top, left });
  }

  function handleDuplicateBatch(source: WarehouseBatchRow) {
    const cloneId = createClientBatchId();
    const resolvedImage = cleanImageUrl(source.image) || productById.get(source.productId)?.image || "";
    const clone: WarehouseBatchRow = {
      id: cloneId,
      productId: source.productId,
      barcode: cleanBarcode(source.barcode) || (source.productId ? String(source.productId) : cloneId),
      title: source.title,
      image: resolvedImage,
      boxes: 0,
      unitsPerBox: Math.max(1, source.unitsPerBox || 1),
      looseUnits: 0,
      expiry: "",
      costPrice: source.costPrice,
      hidden: false,
    };

    const current = batchesRef.current;
    const idx = current.findIndex((item) => item.id === source.id);
    const next = [...current];
    if (idx >= 0) next.splice(idx + 1, 0, clone);
    else next.unshift(clone);
    batchesRef.current = next;
    setBatches(next);

    inFlightRef.current[cloneId] = (inFlightRef.current[cloneId] ?? 0) + 1;
    const persistPromise = source.hidden
      ? (() => {
          const fd = batchToFormData(clone, resolvedImage);
          fd.set("afterBatchId", source.id);
          return saveWarehouseBatch(fd);
        })()
      : duplicateWarehouseBatch(source.id, cloneId).then((res) => {
          if (!res.batch) {
            const fd = batchToFormData(clone, resolvedImage);
            fd.set("afterBatchId", source.id);
            return saveWarehouseBatch(fd);
          }
          return undefined;
        });

    void persistPromise.finally(() => {
      notifyCatalogStockSync();
      window.setTimeout(() => {
        const remaining = (inFlightRef.current[cloneId] ?? 1) - 1;
        if (remaining <= 0) delete inFlightRef.current[cloneId];
        else inFlightRef.current[cloneId] = remaining;
      }, 0);
    });

    window.requestAnimationFrame(() => {
      focusVisibleBatchInput(cloneId, "boxes");
    });
  }

  function handleDeleteBatch(id: string) {
    clearDebounce(id);
    dirtyIdsRef.current.delete(id);
    const next = batchesRef.current.filter((item) => item.id !== id);
    batchesRef.current = next;
    setBatches(next);
    if (focusedIdRef.current === id) {
      focusedIdRef.current = null;
      setFocusedId(null);
      setSortSnapshot(null);
    }
    const fd = new FormData();
    fd.set("batchId", id);
    void deleteWarehouseBatch(fd).then(() => {
      notifyCatalogStockSync();
      router.refresh();
    });
  }

  const stopCameraStream = useCallback(() => {
    if (scanIntervalRef.current !== undefined) {
      window.clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = undefined;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  function flashHighlightBatch(batchId: string) {
    setHighlightedBatchId(batchId);
    window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => setHighlightedBatchId(null), 4500);
    window.requestAnimationFrame(() => scrollVisibleBatchIntoView(batchId));
  }

  async function handlePasteTitle() {
    let pasted = "";
    try {
      if (navigator.clipboard?.readText) {
        pasted = (await navigator.clipboard.readText()).trim();
      }
    } catch {
      /* Clipboard read permission blocked — fall back to prompt */
    }
    if (!pasted && typeof window !== "undefined") {
      const manual = window.prompt("Paste product title:");
      pasted = (manual || "").trim();
    }
    if (!pasted) return;
    setQuickTitle(pasted);
    setScanSheet((prev) => (prev ? { ...prev, title: pasted } : prev));
  }

  const resolveBarcodeLookup = useCallback(async (
    rawInput: string,
    options: { openSheet?: boolean; origin?: "photo" | "video" | "manual" } = { openSheet: true, origin: "manual" },
  ) => {
    const code = cleanBarcode(rawInput);
    const codeNorm = normalizeBarcode(code);
    if (!code || !codeNorm) return;
    if (options.origin) lastScanOriginRef.current = options.origin;
    const requestEpoch = lookupEpochRef.current;

    // Always populate Quick Add Barcode immediately
    setQuickBarcode(code);

    const shouldOpenSheet = options.openSheet !== false;
    const defaultGoogleUrl = `https://www.google.com/search?q=${encodeURIComponent(code)}`;

    // 1. Check local Warehouse Inventory batches first using strict normalizeBarcode (+ ITF-14 inner EAN match)
    const localBatch = batchesRef.current.find((batch) => barcodesMatch(code, batch.barcode));
    if (localBatch) {
      const batchImg = cleanImageUrl(localBatch.image) || productById.get(localBatch.productId)?.image || "";
      const resolvedBrand = brandOf(localBatch);
      const costStr = localBatch.costPrice != null ? (localBatch.costPrice / 100).toFixed(2) : "";
      setQuickBarcode(cleanBarcode(localBatch.barcode) || code);
      setQuickTitle(localBatch.title);
      setQuickBrand(resolvedBrand);
      setQuickImage(batchImg);
      setQuickProductId(String(localBatch.productId || 0));
      setQuickCost(costStr);
      setLookupStatus({
        tone: "success",
        message: `✓ Already in Warehouse ("${localBatch.title}")`,
        matchedBatchId: localBatch.id,
      });

      if (shouldOpenSheet) {
        setScanSheet({
          code: cleanBarcode(localBatch.barcode) || code,
          loading: false,
          mode: "existing",
          existingBatchId: localBatch.id,
          productId: localBatch.productId || 0,
          title: localBatch.title,
          brand: resolvedBrand,
          imageUrl: batchImg,
          currentStock: warehouseUnits(localBatch),
          sourceLabel: "Already in Warehouse",
          googleUrl: defaultGoogleUrl,
          boxes: "0",
          unitsPerBox: String(Math.max(1, localBatch.unitsPerBox || 1)),
          looseUnits: "1",
          expiry: localBatch.expiry || "",
          costAed: costStr,
        });
      } else {
        setQuery("");
        setBrandFilter("all");
        flashHighlightBatch(localBatch.id);
        window.requestAnimationFrame(() => quickBoxesRef.current?.focus());
      }
      return;
    }

    // 2. Check Store Catalog Products second using strict normalizeBarcode
    const localProduct = findMatchingStoreProduct(code, list);
    if (localProduct) {
      const displayTitle =
        localProduct.brand && !localProduct.name.toLowerCase().includes(localProduct.brand.toLowerCase())
          ? `${localProduct.brand} · ${localProduct.name}`
          : localProduct.name;
      const econCost = economics[localProduct.id]?.costPrice ?? localProduct.costPrice ?? null;
      const costStr = econCost != null ? (econCost / 100).toFixed(2) : "";
      const imgUrl = cleanImageUrl(localProduct.image || "");
      setQuickBarcode(code);
      setQuickProductId(String(localProduct.id));
      setQuickBrand(localProduct.brand || "");
      setQuickTitle(displayTitle);
      setQuickImage(imgUrl);
      setQuickCost(costStr);

      // Also check if another warehouse batch is already linked to this store productId
      const linkedWarehouseBatch = batchesRef.current.find((item) => item.productId === localProduct.id);
      setLookupStatus({
        tone: "success",
        message: linkedWarehouseBatch
          ? `✓ Already in Warehouse ("${linkedWarehouseBatch.title}")`
          : `✓ Matched Store Product: ${displayTitle}`,
        matchedBatchId: linkedWarehouseBatch?.id,
      });

      if (shouldOpenSheet) {
        setScanSheet({
          code,
          loading: false,
          mode: "existing",
          existingBatchId: linkedWarehouseBatch?.id ?? null,
          productId: localProduct.id,
          title: linkedWarehouseBatch?.title || displayTitle,
          brand: localProduct.brand || "",
          imageUrl: cleanImageUrl(linkedWarehouseBatch?.image || "") || imgUrl,
          currentStock: linkedWarehouseBatch ? warehouseUnits(linkedWarehouseBatch) : Math.max(0, localProduct.stock ?? 0),
          sourceLabel: linkedWarehouseBatch ? "Already in Warehouse" : "Matched Store Product",
          googleUrl: defaultGoogleUrl,
          boxes: "0",
          unitsPerBox: String(Math.max(1, linkedWarehouseBatch?.unitsPerBox || 1)),
          looseUnits: "1",
          expiry: linkedWarehouseBatch?.expiry || "",
          costAed: linkedWarehouseBatch?.costPrice != null ? (linkedWarehouseBatch.costPrice / 100).toFixed(2) : costStr,
        });
      } else {
        window.requestAnimationFrame(() => quickBoxesRef.current?.focus());
      }
      return;
    }

    // 3. Query universal multi-sector lookup via /api/barcode-lookup
    setLookupBusy(true);
    setQuickTitle("");
    setQuickBrand("");
    setQuickImage("");
    setLookupStatus({ tone: "info", message: "Looking up product..." });
    if (shouldOpenSheet) {
      setScanSheet({
        code,
        loading: true,
        mode: "new",
        existingBatchId: null,
        productId: 0,
        title: "",
        brand: "",
        imageUrl: "",
        currentStock: 0,
        sourceLabel: "Looking up product…",
        googleUrl: defaultGoogleUrl,
        boxes: "1",
        unitsPerBox: "1",
        looseUnits: "0",
        expiry: "",
        costAed: "",
      });
    }

    try {
      const response = await fetch(`/api/barcode-lookup?code=${encodeURIComponent(code)}`);
      // A reset happened while the request was in flight: do not re-populate the cleared screen.
      if (requestEpoch !== lookupEpochRef.current) return;
      const data = (await response.json()) as {
        found?: boolean;
        title?: string;
        brand?: string;
        imageUrl?: string;
        source?: string;
        googleUrl?: string;
      };
      const resolvedGoogleUrl = (data.googleUrl || "").trim() || defaultGoogleUrl;

      if (data.found && (data.title || data.brand)) {
        const foundBrand = (data.brand || "").trim();
        const foundTitle = (data.title || "").trim();
        const combinedTitle =
          foundBrand && foundTitle && !foundTitle.toLowerCase().includes(foundBrand.toLowerCase())
            ? `${foundBrand} · ${foundTitle}`
            : foundTitle || foundBrand;
        let matchedProductId = 0;
        let matchedImage = (data.imageUrl || "").trim();
        let matchedCostStr = "";

        const catalogByTitle = list.find(
          (product) =>
            Boolean(foundTitle) &&
            (product.name.trim().toLowerCase() === foundTitle.toLowerCase() ||
              foundTitle.toLowerCase().includes(product.name.trim().toLowerCase())),
        );
        if (catalogByTitle) {
          matchedProductId = catalogByTitle.id;
          const econCost = economics[catalogByTitle.id]?.costPrice ?? catalogByTitle.costPrice ?? null;
          if (econCost != null) matchedCostStr = (econCost / 100).toFixed(2);
          if (!matchedImage && catalogByTitle.image) matchedImage = cleanImageUrl(catalogByTitle.image);
        }

        // Auto-populate ALL THREE fields in Quick Add Row: barcode, title (brand + product name), and imageUrl
        setQuickBarcode(code);
        setQuickBrand(foundBrand);
        setQuickTitle(combinedTitle);
        setQuickImage(matchedImage);
        setQuickProductId(matchedProductId ? String(matchedProductId) : "0");
        if (matchedCostStr) setQuickCost(matchedCostStr);

        const existingForCatalog = matchedProductId
          ? batchesRef.current.find((item) => item.productId === matchedProductId)
          : undefined;

        setLookupStatus({
          tone: "success",
          message: `✓ Auto-filled${data.source ? ` via ${data.source}` : ""}: ${combinedTitle}`,
          googleUrl: resolvedGoogleUrl,
        });

        if (shouldOpenSheet) {
          if (existingForCatalog) {
            setScanSheet({
              code,
              loading: false,
              mode: "existing",
              existingBatchId: existingForCatalog.id,
              productId: existingForCatalog.productId || matchedProductId,
              title: existingForCatalog.title || combinedTitle,
              brand: foundBrand || brandOf(existingForCatalog),
              imageUrl: cleanImageUrl(existingForCatalog.image) || matchedImage,
              currentStock: warehouseUnits(existingForCatalog),
              sourceLabel: "Already in Warehouse",
              googleUrl: resolvedGoogleUrl,
              boxes: "0",
              unitsPerBox: String(Math.max(1, existingForCatalog.unitsPerBox || 1)),
              looseUnits: "1",
              expiry: existingForCatalog.expiry || "",
              costAed: existingForCatalog.costPrice != null ? (existingForCatalog.costPrice / 100).toFixed(2) : matchedCostStr,
            });
          } else {
            // Auto-populate ALL THREE fields in Instant Scan Result Sheet: code, title (brand + product name), and imageUrl
            setScanSheet({
              code,
              loading: false,
              mode: catalogByTitle ? "existing" : "new",
              existingBatchId: null,
              productId: matchedProductId,
              title: combinedTitle,
              brand: foundBrand || catalogByTitle?.brand || "",
              imageUrl: matchedImage,
              currentStock: catalogByTitle ? Math.max(0, catalogByTitle.stock ?? 0) : 0,
              sourceLabel: catalogByTitle
                ? "Matched Store Product"
                : `Auto-filled${data.source ? ` · ${data.source}` : ""}`,
              googleUrl: resolvedGoogleUrl,
              boxes: catalogByTitle ? "0" : "1",
              unitsPerBox: "1",
              looseUnits: catalogByTitle ? "1" : "0",
              expiry: "",
              costAed: matchedCostStr,
            });
          }
        } else {
          window.requestAnimationFrame(() => quickBoxesRef.current?.focus());
        }
      } else {
        setQuickBarcode(code);
        setLookupStatus({
          tone: "warn",
          message: `Barcode ${code} not yet indexed online — use Paste Title or Search Google.`,
          googleUrl: resolvedGoogleUrl,
        });
        if (shouldOpenSheet) {
          setScanSheet({
            code,
            loading: false,
            mode: "new",
            existingBatchId: null,
            productId: 0,
            title: "",
            brand: "",
            imageUrl: "",
            currentStock: 0,
            sourceLabel: "New Barcode — Enter or Paste Title",
            googleUrl: resolvedGoogleUrl,
            boxes: "1",
            unitsPerBox: "1",
            looseUnits: "0",
            expiry: "",
            costAed: "",
          });
        } else {
          window.requestAnimationFrame(() => quickTitleRef.current?.focus());
        }
      }
    } catch {
      if (requestEpoch !== lookupEpochRef.current) return;
      setQuickBarcode(code);
      setLookupStatus({
        tone: "warn",
        message: `Could not reach barcode lookup service for ${code}.`,
        googleUrl: defaultGoogleUrl,
      });
      if (shouldOpenSheet) {
        setScanSheet({
          code,
          loading: false,
          mode: "new",
          existingBatchId: null,
          productId: 0,
          title: "",
          brand: "",
          imageUrl: "",
          currentStock: 0,
          sourceLabel: "New Barcode — Enter or Paste Title",
          googleUrl: defaultGoogleUrl,
          boxes: "1",
          unitsPerBox: "1",
          looseUnits: "0",
          expiry: "",
          costAed: "",
        });
      } else {
        window.requestAnimationFrame(() => quickTitleRef.current?.focus());
      }
    } finally {
      setLookupBusy(false);
    }
  }, [brandOf, economics, list, productById]);

  function openCameraScanner(startLive = false) {
    setHoverPreview(null);
    setScannerError("");
    setLiveVideoEnabled(startLive);
    setScannerStatus(startLive ? "Starting 1080p continuous-autofocus camera…" : "");
    setScannerManualCode(quickBarcode);
    setScannerOpen(true);
  }

  function closeCameraScanner() {
    stopCameraStream();
    setLiveVideoEnabled(false);
    setScannerOpen(false);
  }

  async function handleScanPhotoFile(file: File) {
    setHoverPreview(null);
    setPhotoDecoding(true);
    setScannerError("");
    const scanEpoch = lookupEpochRef.current;
    try {
      const { code, unsupported } = await decodeBarcodeFromPhoto(file);
      // The operator reset / closed the scan while the photo was decoding — stay cleared.
      if (scanEpoch !== lookupEpochRef.current) return;
      if (code) {
        closeCameraScanner();
        void resolveBarcodeLookup(code, { openSheet: true, origin: "photo" });
        return;
      }
      setLiveVideoEnabled(false);
      setScannerManualCode(quickBarcode);
      setScannerError(
        unsupported
          ? "Photo barcode decoding requires a browser with BarcodeDetector support (e.g. Chrome on Android/Desktop). Type or scan the barcode digits below, or try Live Video."
          : "Could not read a clear barcode from that photo. Hold the camera steady ~12–18 cm from the barcode in bright light and tap Take Photo / Scan again, or enter digits below.",
      );
      setScannerOpen(true);
    } catch {
      setLiveVideoEnabled(false);
      setScannerError("Could not decode barcode from image. Retake photo in clear light or enter digits below.");
      setScannerOpen(true);
    } finally {
      setPhotoDecoding(false);
    }
  }

  function resetQuickAddFields() {
    setQuickBarcode("");
    setQuickTitle("");
    setQuickBrand("");
    setQuickImage("");
    setQuickProductId("0");
    setQuickBoxes("");
    setQuickUnitsPerBox("");
    setQuickLoose("");
    setQuickExpiry("");
    setQuickCost("");
    setLookupStatus(null);
    setQuery("");
    setBrokenImages({});
    setImageStages({});
  }

  /** Green confirmation toast; auto-dismisses after 3 seconds. */
  function showAddedToast(message = "✓ Product added to warehouse") {
    setAddedToast(message);
    window.clearTimeout(addedToastTimerRef.current);
    addedToastTimerRef.current = window.setTimeout(() => setAddedToast(""), 3000);
  }

  /**
   * Direct-first failure handler: an external URL gets exactly one retry through /api/image-proxy, a
   * same-origin/relative URL (which the proxy cannot help) and a second proxy failure both resolve to
   * the clean package placeholder instead of re-requesting the same broken source.
   */
  function handleImageError(key: string, rawSrc = "") {
    setImageStages((current) => {
      const canProxy = isExternalImageUrl((rawSrc || "").trim());
      if (!canProxy || current[key] === "proxy") return { ...current, [key]: "failed" };
      return { ...current, [key]: "proxy" };
    });
    setBrokenImages((current) => (current[key] ? current : { ...current, [key]: true }));
  }

  /** Package glyph used whenever a remote thumbnail is missing or failed to load. */
  function renderThumb(key: string, rawSrc: string, alt: string, className: string) {
    const direct = (rawSrc || "").trim();
    // Retry blocked CDN images once through the proxy before giving up on the thumbnail.
    const src = imageProxyUrl(direct);
    const stage = imageStages[key];
    if (!direct || !src || stage === "failed" || (stage !== "proxy" && brokenImages[key] && !isExternalImageUrl(direct))) {
      return (
        <span
          role="img"
          aria-label="No product image"
          className={`${className} flex items-center justify-center bg-white text-[#9a5d52]`}
        >
          <svg width="55%" height="55%" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 8.5 12 3 3 8.5v7L12 21l9-5.5v-7Z" />
            <path d="M3 8.5 12 14l9-5.5" />
            <path d="M12 14v7" />
          </svg>
        </span>
      );
    }
    return (
      <img
        src={stage === "proxy" ? src : direct}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        decoding="async"
        onError={() => handleImageError(key, direct)}
        className={`${className} object-contain`}
      />
    );
  }

  /** Clears every scan artefact so the next scan starts from a blank slate. */
  function clearScanResultState() {
    setScannerOpen(false);
    setLiveVideoEnabled(false);
    setDuplicateConfirm(null);
    setScanSheet(null);
    setLookupStatus(null);
    setLookupBusy(false);
    setScannerManualCode("");
    resetQuickAddFields();
  }

  /**
   * ROOT-CAUSE RESET: wipes EVERY search / scan / lookup artefact — the sticky mobile search bar
   * (`query`), the whole Quick Add row, the green "Auto-filled via Google Search" card and its data, the
   * scan result sheet, the duplicate dialog and the scanner modal — so nothing can stay stuck on screen
   * after Add / Sync, Scan Next (No Save), skip, or closing the scan result.
   */
  function resetAllScanAndSearchState() {
    lookupEpochRef.current += 1;
    setLookupBusy(false);
    setQuery("");
    setBrandFilter("all");
    setScannerOpen(false);
    setLiveVideoEnabled(false);
    setScannerStatus("");
    setScannerError("");
    setScannerManualCode("");
    setPhotoDecoding(false);
    setScanSheet(null);
    setScanSheetSaving(false);
    setDuplicateConfirm(null);
    setDuplicateBusy(false);
    setLookupBusy(false);
    setLookupStatus(null);
    resetQuickAddFields();
  }

  function triggerFollowUpScan() {
    if (lastScanOriginRef.current === "video") {
      openCameraScanner(true);
    } else {
      scanNextPhotoInputRef.current?.click();
    }
  }

  function handleSkipAndScanNext() {
    if (scanSheetSaving) return;
    // Clear the search bar, barcode input, lookup state, duplicate prompt and the green auto-fill card
    // first, so nothing from this scan can bleed into the next one.
    resetAllScanAndSearchState();
    triggerFollowUpScan();
  }

  function handleConfirmUpdateExisting() {
    if (!duplicateConfirm || duplicateBusy) return;
    const { existingBatch, incoming, source, scanNext } = duplicateConfirm;
    const latestExisting =
      batchesRef.current.find((item) => item.id === existingBatch.id) ?? existingBatch;

    const effectiveUnitsPerBox = incoming.hasExplicitUnitsPerBox
      ? incoming.unitsPerBox
      : Math.max(1, latestExisting.unitsPerBox || 1);
    const addedUnits = incoming.boxes * effectiveUnitsPerBox + incoming.looseUnits;
    const hasMetadataPatch =
      Boolean(incoming.expiry) ||
      incoming.costPrice !== null ||
      (incoming.hasExplicitTitle && incoming.title !== latestExisting.title);

    if (scanNext) {
      resetAllScanAndSearchState();
      triggerFollowUpScan();
    } else {
      resetAllScanAndSearchState();
      if (source === "quickAdd") resetQuickAddFields();
    }

    // If 0 boxes & 0 loose units were entered (and no metadata change), jump directly to & focus the original row for editing
    if (addedUnits === 0 && !hasMetadataPatch && !latestExisting.hidden) {
      setQuery("");
      setBrandFilter("all");
      flashHighlightBatch(latestExisting.id);
      if (!scanNext) {
        window.requestAnimationFrame(() => focusVisibleBatchInput(latestExisting.id, "boxes"));
      }
      return;
    }

    setDuplicateBusy(true);
    window.clearTimeout(pullTimerRef.current);

    const finalImg = cleanImageUrl(latestExisting.image) || cleanImageUrl(incoming.image);
    const updatedBatch: WarehouseBatchRow = {
      ...latestExisting,
      hidden: false,
      barcode: cleanBarcode(latestExisting.barcode) || incoming.barcode,
      title: incoming.hasExplicitTitle && incoming.title ? incoming.title : latestExisting.title,
      image: finalImg,
      boxes: latestExisting.boxes + incoming.boxes,
      unitsPerBox: effectiveUnitsPerBox,
      looseUnits: latestExisting.looseUnits + incoming.looseUnits,
      expiry: incoming.expiry || latestExisting.expiry,
      costPrice: incoming.costPrice !== null ? incoming.costPrice : latestExisting.costPrice,
    };

    inFlightRef.current[latestExisting.id] = (inFlightRef.current[latestExisting.id] ?? 0) + 1;
    const next = batchesRef.current.map((item) => (item.id === latestExisting.id ? updatedBatch : item));
    batchesRef.current = next;
    setBatches(next);
    setPullFeedback(
      addedUnits > 0
        ? `✓ Updated original "${updatedBatch.title}" (+${addedUnits} units)`
        : `✓ Updated original "${updatedBatch.title}"`,
    );
    pullTimerRef.current = window.setTimeout(() => setPullFeedback(""), 3500);

    if (!scanNext) {
      setQuery("");
      setBrandFilter("all");
      flashHighlightBatch(latestExisting.id);
    }

    void saveWarehouseBatch(batchToFormData(updatedBatch, finalImg))
      .then(() => {
        notifyCatalogStockSync();
        router.refresh();
      })
      .finally(() => {
        window.setTimeout(() => {
          const rem = (inFlightRef.current[latestExisting.id] ?? 1) - 1;
          if (rem <= 0) delete inFlightRef.current[latestExisting.id];
          else inFlightRef.current[latestExisting.id] = rem;
        }, 0);
        setDuplicateBusy(false);
      });
  }

  function handleConfirmDuplicateNewLot() {
    if (!duplicateConfirm || duplicateBusy) return;
    const { existingBatch, incoming, source, scanNext } = duplicateConfirm;

    if (scanNext) {
      resetAllScanAndSearchState();
      triggerFollowUpScan();
    } else {
      resetAllScanAndSearchState();
      if (source === "quickAdd") resetQuickAddFields();
    }

    setDuplicateBusy(true);
    window.clearTimeout(pullTimerRef.current);

    const newId = createClientBatchId();
    const resolvedImage =
      cleanImageUrl(incoming.image) ||
      cleanImageUrl(existingBatch.image) ||
      productById.get(incoming.productId || existingBatch.productId)?.image ||
      "";
    const createdLot: WarehouseBatchRow = {
      id: newId,
      productId: incoming.productId || existingBatch.productId || 0,
      barcode: incoming.barcode || cleanBarcode(existingBatch.barcode) || newId,
      title: incoming.title || existingBatch.title || "Warehouse item",
      image: resolvedImage,
      boxes: incoming.boxes,
      unitsPerBox: incoming.hasExplicitUnitsPerBox
        ? incoming.unitsPerBox
        : Math.max(1, existingBatch.unitsPerBox || 1),
      looseUnits: incoming.looseUnits,
      expiry: incoming.expiry,
      costPrice: incoming.costPrice ?? incoming.fallbackCost ?? existingBatch.costPrice ?? null,
      hidden: false,
    };

    inFlightRef.current[newId] = (inFlightRef.current[newId] ?? 0) + 1;
    const current = batchesRef.current;
    const existingIdx = current.findIndex((item) => item.id === existingBatch.id);
    const next = [...current];
    if (existingIdx >= 0) next.splice(existingIdx + 1, 0, createdLot);
    else next.unshift(createdLot);
    batchesRef.current = next;
    setBatches(next);

    setPullFeedback(`✓ Created new batch / lot for "${createdLot.title}" (${warehouseUnits(createdLot)} units)`);
    pullTimerRef.current = window.setTimeout(() => setPullFeedback(""), 3500);

    if (!scanNext) {
      setQuery("");
      setBrandFilter("all");
      flashHighlightBatch(newId);
      window.requestAnimationFrame(() => focusVisibleBatchInput(newId, createdLot.expiry ? "boxes" : "expiry"));
    }

    const fd = batchToFormData(createdLot, resolvedImage);
    fd.set("afterBatchId", existingBatch.id);
    void saveWarehouseBatch(fd)
      .then(() => {
        notifyCatalogStockSync();
        router.refresh();
      })
      .finally(() => {
        window.setTimeout(() => {
          const rem = (inFlightRef.current[newId] ?? 1) - 1;
          if (rem <= 0) delete inFlightRef.current[newId];
          else inFlightRef.current[newId] = rem;
        }, 0);
        setDuplicateBusy(false);
      });
  }

  function handleCancelDuplicateConfirm() {
    if (duplicateBusy) return;
    // Dismissing the duplicate dialog must blank the search bar, quick-add row and lookup card as well.
    resetAllScanAndSearchState();
  }

  function handleSaveScanSheet(scanNext: boolean) {
    if (!scanSheet || scanSheet.loading || scanSheetSaving) return;

    // Snapshot the sheet and blank the whole search/lookup UI immediately; the rest works from `sheet`.
    const sheet = { ...scanSheet };
    resetAllScanAndSearchState();

    const code = cleanBarcode(sheet.code);
    const boxes = Math.max(0, Math.round(Number(sheet.boxes) || 0));
    const unitsPerBox = Math.max(1, Math.round(Number(sheet.unitsPerBox) || 1));
    const looseUnits = Math.max(0, Math.round(Number(sheet.looseUnits) || 0));
    const rawCost = sheet.costAed.trim();
    const parsedCost = rawCost === "" ? null : Math.max(0, Math.round(Number(rawCost) * 100));
    const validCost = parsedCost !== null && Number.isFinite(parsedCost) ? parsedCost : null;

    const linkedProduct = sheet.productId ? productById.get(sheet.productId) : undefined;
    const rawTitle = sheet.title.trim();
    const rawBrand = sheet.brand.trim();
    const finalTitle =
      rawBrand && rawTitle && !rawTitle.toLowerCase().includes(rawBrand.toLowerCase())
        ? `${rawBrand} · ${rawTitle}`
        : rawTitle || rawBrand || linkedProduct?.name || `Item ${code}`;
    const finalImage = cleanImageUrl(sheet.imageUrl) || cleanImageUrl(linkedProduct?.image || "");
    const fallbackCost = linkedProduct ? (economics[linkedProduct.id]?.costPrice ?? linkedProduct.costPrice ?? null) : null;

    const existing =
      (sheet.existingBatchId
        ? batchesRef.current.find((item) => item.id === sheet.existingBatchId)
        : undefined) ??
      batchesRef.current.find(
        (item) => Boolean(normalizeBarcode(code)) && barcodesMatch(code, item.barcode),
      );

    // GUARDRAIL: Stop immediate write when barcode already exists in Warehouse and ask user explicitly
    if (existing) {
      setDuplicateConfirm({
        source: "scanSheet",
        scanNext,
        existingBatch: existing,
        incoming: {
          barcode: code || cleanBarcode(existing.barcode),
          productId: sheet.productId || existing.productId || 0,
          title: finalTitle,
          hasExplicitTitle: Boolean(rawTitle) && rawTitle !== existing.title,
          image: finalImage,
          boxes,
          unitsPerBox,
          looseUnits,
          hasExplicitUnitsPerBox: sheet.unitsPerBox.trim() !== "",
          expiry: sheet.expiry,
          costPrice: validCost,
          fallbackCost,
        },
      });
      return;
    }

    // Trigger next scan synchronously inside the user gesture so mobile browsers open native camera immediately
    if (scanNext) triggerFollowUpScan();

    setScanSheetSaving(true);
    window.clearTimeout(pullTimerRef.current);

    const newId = createClientBatchId();
    const createdBatch: WarehouseBatchRow = {
      id: newId,
      productId: sheet.productId || 0,
      barcode: code || newId,
      title: finalTitle,
      image: finalImage,
      boxes,
      unitsPerBox,
      looseUnits,
      expiry: sheet.expiry,
      costPrice: validCost !== null ? validCost : fallbackCost,
      hidden: false,
    };

    inFlightRef.current[newId] = (inFlightRef.current[newId] ?? 0) + 1;
    const next = [createdBatch, ...batchesRef.current];
    batchesRef.current = next;
    setBatches(next);
    setPullFeedback(`✓ Added "${finalTitle}" (${warehouseUnits(createdBatch)} units)`);
    pullTimerRef.current = window.setTimeout(() => setPullFeedback(""), 3500);
    if (!scanNext) flashHighlightBatch(newId);
    showAddedToast();

    void saveWarehouseBatch(batchToFormData(createdBatch, finalImage))
      .then(() => {
        notifyCatalogStockSync();
        router.refresh();
      })
      .finally(() => {
        window.setTimeout(() => {
          const rem = (inFlightRef.current[newId] ?? 1) - 1;
          if (rem <= 0) delete inFlightRef.current[newId];
          else inFlightRef.current[newId] = rem;
        }, 0);
        setScanSheetSaving(false);
      });
  }

  async function handleQuickAddSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (quickSubmitting) return;

    const barcode = cleanBarcode(quickBarcode);
    const productId = Math.max(0, Math.round(Number(quickProductId) || 0));
    const effectiveBarcode = barcode || (productId ? String(productId) : "");
    const linkedProduct = productId ? productById.get(productId) : undefined;
    const rawTitle = quickTitle.trim();
    const finalTitle =
      quickBrand.trim() && rawTitle && !rawTitle.toLowerCase().includes(quickBrand.trim().toLowerCase())
        ? `${quickBrand.trim()} · ${rawTitle}`
        : rawTitle || linkedProduct?.name || "New warehouse item";

    const boxes = Math.max(0, Math.round(Number(quickBoxes) || 0));
    const unitsPerBox = Math.max(1, Math.round(Number(quickUnitsPerBox) || 1));
    const looseUnits = Math.max(0, Math.round(Number(quickLoose) || 0));
    const parsedCost = quickCost.trim() === "" ? null : Math.max(0, Math.round(Number(quickCost) * 100));
    const validCost = parsedCost !== null && Number.isFinite(parsedCost) ? parsedCost : null;
    const fallbackCost = linkedProduct ? (economics[productId]?.costPrice ?? linkedProduct.costPrice ?? null) : null;
    const finalCost = validCost !== null ? validCost : fallbackCost;
    const finalImage = cleanImageUrl(quickImage) || cleanImageUrl(linkedProduct?.image || "");

    // Clear the sticky search/scan bar, green lookup card and every quick-add field the instant the
    // user commits, even if a duplicate dialog or a slow network follows.
    resetAllScanAndSearchState();

    const existing =
      batchesRef.current.find(
        (batch) => Boolean(normalizeBarcode(effectiveBarcode)) && barcodesMatch(effectiveBarcode, batch.barcode),
      ) ??
      (productId > 0 ? batchesRef.current.find((batch) => batch.productId === productId) : undefined);

    // GUARDRAIL: Stop immediate creation/merge when barcode already exists in Warehouse and ask user explicitly
    if (existing) {
      setDuplicateConfirm({
        source: "quickAdd",
        scanNext: false,
        existingBatch: existing,
        incoming: {
          barcode: effectiveBarcode || cleanBarcode(existing.barcode),
          productId: productId || existing.productId || 0,
          title: finalTitle,
          hasExplicitTitle: Boolean(rawTitle) && rawTitle !== existing.title,
          image: finalImage,
          boxes,
          unitsPerBox,
          looseUnits,
          hasExplicitUnitsPerBox: quickUnitsPerBox.trim() !== "",
          expiry: quickExpiry,
          costPrice: validCost,
          fallbackCost,
        },
      });
      return;
    }

    setQuickSubmitting(true);
    try {
      const newId = createClientBatchId();
      const created: WarehouseBatchRow = {
        id: newId,
        productId,
        barcode: effectiveBarcode || newId,
        title: finalTitle,
        image: finalImage,
        boxes,
        unitsPerBox,
        looseUnits,
        expiry: quickExpiry,
        costPrice: finalCost,
        hidden: false,
      };
      inFlightRef.current[newId] = (inFlightRef.current[newId] ?? 0) + 1;
      const next = [...batchesRef.current, created];
      batchesRef.current = next;
      setBatches(next);
      try {
        await saveWarehouseBatch(batchToFormData(created, finalImage));
        notifyCatalogStockSync();
      } finally {
        window.setTimeout(() => {
          const rem = (inFlightRef.current[newId] ?? 1) - 1;
          if (rem <= 0) delete inFlightRef.current[newId];
          else inFlightRef.current[newId] = rem;
        }, 0);
      }
      flashHighlightBatch(newId);
      showAddedToast();
      router.refresh();
    } finally {
      setQuickSubmitting(false);
    }
  }

  useEffect(() => () => {
    for (const timer of Object.values(timersRef.current)) window.clearTimeout(timer);
    timersRef.current = {};
    window.clearTimeout(pullTimerRef.current);
    window.clearTimeout(highlightTimerRef.current);
    window.clearTimeout(addedToastTimerRef.current);
    stopCameraStream();
  }, [stopCameraStream]);

  useEffect(() => {
    if (!scannerOpen) {
      stopCameraStream();
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        stopCameraStream();
        setLiveVideoEnabled(false);
        setScannerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);

    if (!liveVideoEnabled) {
      stopCameraStream();
      return () => {
        window.removeEventListener("keydown", onKeyDown);
      };
    }

    let cancelled = false;
    const scanSessionEpoch = lookupEpochRef.current;

    void (async () => {
      const DetectorCtor = getBarcodeDetectorCtor();
      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setScannerStatus("");
          setScannerError("Live video camera access requires HTTPS. Use Take Photo / Scan above or enter barcode digits below.");
        }
        return;
      }

      try {
        const videoConstraints: MediaTrackConstraints & Record<string, unknown> = {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          focusMode: "continuous",
        };
        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }

        const [videoTrack] = stream.getVideoTracks();
        if (videoTrack?.applyConstraints) {
          void videoTrack
            .applyConstraints({
              advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet],
            })
            .catch(() => { /* Continuous focus constraint is optional on desktop webcams */ });
        }

        mediaStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => { /* autoplay handled by playsInline + muted */ });
        }

        if (!DetectorCtor) {
          setScannerStatus("");
          setScannerError("Live BarcodeDetector API is not supported on this browser — use Take Photo / Scan on Chrome Android or type the barcode below.");
          return;
        }

        const detector = await createBarcodeDetector(DetectorCtor);
        if (cancelled) return;
        setScannerStatus("Live 1080p autofocus active — hold barcode steady in frame…");
        let busyFrame = false;
        scanIntervalRef.current = window.setInterval(() => {
          const videoEl = videoRef.current;
          if (cancelled || busyFrame || !videoEl || videoEl.readyState < 2) return;
          busyFrame = true;
          void detector
            .detect(videoEl)
            .then((codes) => {
              if (cancelled) return;
              const hit = codes.find((item) => item.rawValue && item.rawValue.trim())?.rawValue?.trim();
              if (hit) {
                stopCameraStream();
                setLiveVideoEnabled(false);
                setScannerOpen(false);
                // Ignore a barcode that landed after the operator reset the scan state.
                if (scanSessionEpoch === lookupEpochRef.current) {
                  void resolveBarcodeLookup(hit, { openSheet: true, origin: "video" });
                }
              }
            })
            .catch(() => { /* ignore transient frame decode error */ })
            .finally(() => {
              busyFrame = false;
            });
        }, 200);
      } catch {
        if (!cancelled) {
          setScannerStatus("");
          setScannerError("Camera permission was denied or unavailable. Use Take Photo / Scan above or enter barcode digits below.");
        }
      }
    })();

    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKeyDown);
      stopCameraStream();
    };
  }, [scannerOpen, liveVideoEnabled, resolveBarcodeLookup, stopCameraStream]);

  useEffect(() => {
    if (!scanSheet || duplicateConfirm) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !scanSheetSaving) {
        resetAllScanAndSearchState();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [scanSheet, scanSheetSaving, duplicateConfirm]);

  useEffect(() => {
    if (!duplicateConfirm) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !duplicateBusy) {
        resetAllScanAndSearchState();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [duplicateConfirm, duplicateBusy]);

  useEffect(() => {
    if (!pickerOpen) return;
    const frame = window.requestAnimationFrame(() => pickerSearchRef.current?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !importingPicker) setPickerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [pickerOpen, importingPicker]);

  useEffect(() => {
    if (!exportModalOpen) return;
    const frame = window.requestAnimationFrame(() => exportSearchRef.current?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !exporting) setExportModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [exportModalOpen, exporting]);

  useEffect(() => {
    if (!hoverPreview) return;
    const dismiss = () => setHoverPreview(null);
    window.addEventListener("scroll", dismiss, true);
    return () => window.removeEventListener("scroll", dismiss, true);
  }, [hoverPreview]);

  useEffect(() => {
    const normalized = initialBatches.map((batch) => normalizeBatch(batch));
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
      // Keep any newly cloned in-flight batches that haven't arrived in initialBatches yet
      for (const local of current) {
        if ((inFlightRef.current[local.id] ?? 0) > 0 && !merged.some((item) => item.id === local.id)) {
          merged.push(local);
        }
      }
      batchesRef.current = merged;
      return merged;
    });
    const dirty = normalized.filter(
      (batch, index) =>
        Boolean(batch.barcode) &&
        batch.barcode !== initialBatches[index].barcode.trim() &&
        focusedIdRef.current !== batch.id &&
        !dirtyIdsRef.current.has(batch.id),
    );
    if (!dirty.length) return;
    void (async () => {
      for (const batch of dirty) {
        await saveWarehouseBatch(batchToFormData(batch, productById.get(batch.productId)?.image || ""));
      }
      router.refresh();
    })();
  }, [initialBatches, productById, router]);

  const shown = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const filtered = batches.filter((batch) => {
      if (batch.id === focusedId) return true;
      const batchBrand = brandOf(batch);
      if (brandFilter !== "all" && batchBrand !== brandFilter) return false;
      if (!tokens.length) return true;
      const totalQty = warehouseUnits(batch);
      const statusKeywords = batch.hidden ? "hidden locked" : "active";
      const haystack = `${batch.title} ${batchBrand} ${batch.barcode} ${totalQty} ${batch.expiry} ${statusKeywords}`.toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });

    if (sortBy === "default") return filtered;

    const getUnits = (batch: WarehouseBatchRow) => sortSnapshot?.[batch.id]?.units ?? warehouseUnits(batch);
    const getExpiryKey = (batch: WarehouseBatchRow) => sortSnapshot?.[batch.id]?.expiryKey ?? (batch.expiry || "9999-99-99");

    return [...filtered].sort((a, b) => {
      if (sortBy === "stock-desc") return getUnits(b) - getUnits(a);
      if (sortBy === "stock-asc") return getUnits(a) - getUnits(b);
      if (sortBy === "expiry-asc") {
        const expCmp = getExpiryKey(a).localeCompare(getExpiryKey(b));
        return expCmp !== 0 ? expCmp : getUnits(b) - getUnits(a);
      }
      return 0;
    });
  }, [batches, query, brandFilter, sortBy, focusedId, sortSnapshot, brandOf]);

  const activeBatches = useMemo(() => batches.filter((batch) => !batch.hidden), [batches]);
  const hiddenCount = batches.length - activeBatches.length;
  const lowCount = useMemo(() => activeBatches.filter((batch) => warehouseUnits(batch) <= 10).length, [activeBatches]);
  const totalStockValue = useMemo(() => activeBatches.reduce((sum, batch) => sum + stockValue(batch), 0), [activeBatches]);

  const exportOrderedBatches = useMemo(() => {
    if (sortBy === "default") return batches;
    return [...batches].sort((a, b) => {
      const unitsA = warehouseUnits(a);
      const unitsB = warehouseUnits(b);
      if (sortBy === "stock-desc") return unitsB - unitsA;
      if (sortBy === "stock-asc") return unitsA - unitsB;
      if (sortBy === "expiry-asc") {
        const expA = a.expiry || "9999-99-99";
        const expB = b.expiry || "9999-99-99";
        const cmp = expA.localeCompare(expB);
        return cmp !== 0 ? cmp : unitsB - unitsA;
      }
      return 0;
    });
  }, [batches, sortBy]);

  const filteredExportBatches = useMemo(() => {
    const tokens = exportQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!tokens.length) return exportOrderedBatches;
    return exportOrderedBatches.filter((batch) => {
      const units = warehouseUnits(batch);
      const statusText = `${batch.hidden ? "hidden locked" : "active"} ${units === 0 ? "out of stock zero" : "in stock"}`;
      const haystack = `${batch.title} ${brandOf(batch)} ${batch.barcode} ${units} ${batch.expiry} ${statusText}`.toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }, [exportOrderedBatches, exportQuery, brandOf]);

  const selectedExportBatches = useMemo(
    () => exportOrderedBatches.filter((batch) => exportSelected.has(batch.id)),
    [exportOrderedBatches, exportSelected],
  );
  const selectedExportValue = useMemo(
    () => selectedExportBatches.reduce((sum, batch) => sum + stockValue(batch), 0),
    [selectedExportBatches],
  );
  const activeInStockCount = useMemo(
    () => batches.filter((batch) => !batch.hidden && warehouseUnits(batch) > 0).length,
    [batches],
  );

  function openExportModal() {
    setHoverPreview(null);
    setExportQuery("");
    setExportSelected(
      new Set(
        batches
          .filter((batch) => !batch.hidden && warehouseUnits(batch) > 0)
          .map((batch) => batch.id),
      ),
    );
    setExportModalOpen(true);
  }

  function closeExportModal() {
    if (exporting) return;
    setExportModalOpen(false);
  }

  function toggleExportBatch(id: string) {
    setExportSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectActiveInStockOnly() {
    const next = new Set<string>();
    for (const batch of filteredExportBatches) {
      if (!batch.hidden && warehouseUnits(batch) > 0) {
        next.add(batch.id);
      }
    }
    setExportSelected(next);
  }

  function selectAllExportBatches() {
    const next = new Set<string>();
    for (const batch of filteredExportBatches) {
      next.add(batch.id);
    }
    setExportSelected(next);
  }

  function clearExportSelection() {
    setExportSelected(new Set());
  }

  function importInvoice() {
    const fd = new FormData();
    fd.set("invoiceText", invoiceText);
    startTransition(async () => {
      const result = await importSupplierInvoice(fd);
      applyServerBatches(result.batches);
      setInvoiceText("");
      setImportResult(`✓ ${result.updated} updated · ${result.created} created (${result.total} lines)`);
      router.refresh();
    });
  }

  async function handleDownloadSelectedExcel() {
    if (exporting || selectedExportBatches.length === 0) return;
    setExporting(true);
    try {
      const xlsxBytes = await generateWarehouseXlsx(selectedExportBatches, list, includeCost);
      const copy = new Uint8Array(xlsxBytes.byteLength);
      copy.set(xlsxBytes);
      const blob = new Blob([copy], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const dateStamp = new Date().toISOString().slice(0, 10);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `glova-warehouse-inventory-${dateStamp}.xlsx`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportModalOpen(false);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl italic text-[#9a5d52] sm:text-4xl">Full WMS · Warehouse Inventory</h1>
          <p className="mt-0.5 text-xs text-[#6b5a56]">Unlimited batches · Boxes × units + loose units · FEFO expiry · supplier invoice sync</p>
        </div>
        <div className="rounded-xl border border-[#dfc1b5]/60 bg-white px-4 py-1.5 text-end shadow-xs">
          <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">Total Warehouse Value</span>
          <strong className="tabular-nums text-sm text-[#2e1520]">{isGuest ? "—" : money(totalStockValue)}</strong>
          {hiddenCount > 0 && (
            <span className="block text-[9px] text-[#6b5a56]">{hiddenCount} hidden/locked excluded</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={includeCost} disabled={isGuest} onChange={(event) => setIncludeCost(event.target.checked)} />
            Include Purchase/Cost Prices in Export
          </label>
          <button type="button" disabled={exporting} onClick={openExportModal} className={btn}>
            {exporting ? "Generating Excel…" : "Export Excel (.xlsx)"}
          </button>
        </div>
      </div>

      {/* Auto-dismissing success toast shown after every successful Add / Sync */}
      {addedToast && (
        <div
          role="status"
          aria-live="polite"
          className="sticky top-2 z-40 flex items-center justify-between gap-3 rounded-xl border border-[#a9d5b7] bg-[#e9f6ee] px-4 py-2.5 text-xs font-semibold text-[#1d5634] shadow-sm"
        >
          <span>{addedToast}</span>
          <button
            type="button"
            onClick={() => {
              window.clearTimeout(addedToastTimerRef.current);
              setAddedToast("");
            }}
            aria-label="Dismiss confirmation"
            className="text-[11px] font-bold text-[#1d5634]/70 transition hover:text-[#1d5634]"
          >
            ✕
          </button>
        </div>
      )}

      {lowStockAlert && lowCount > 0 && (
        <div role="alert" className="rounded-xl border border-[#e8c987] bg-[#fbf3dd] px-4 py-2 text-xs font-medium text-[#5b4310]">
          Low-stock alert: {lowCount} batch(es) have 10 or fewer units. Review replenishment.
        </div>
      )}

      {/* Sleek Compact Top Toolbar: Stacked 1–2 col on Mobile · Single-Row on lg+ Desktop */}
      <section aria-label="Warehouse sync tools" className="rounded-2xl border border-[#dfc1b5]/60 bg-white px-3.5 py-2.5 shadow-xs">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:flex-nowrap lg:items-center lg:gap-2">
          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#9a5d52]">1 · Store Sync</span>
            <button
              type="button"
              onClick={openStorePicker}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#2e1520] px-3.5 py-2 text-xs font-medium text-white transition hover:opacity-90 lg:py-1.5"
            >
              Pull from Store Products
            </button>
            {pullFeedback && (
              <span role="status" className="whitespace-nowrap rounded-full border border-[#a9d5b7] bg-[#e9f6ee] px-2.5 py-0.5 text-[11px] font-semibold text-[#1d5634]">
                {pullFeedback}
              </span>
            )}
          </div>

          <span aria-hidden="true" className="hidden h-6 w-px shrink-0 bg-[#ead7cf] lg:block" />

          <div className="grid grid-cols-2 gap-2 border-t border-[#f1e4df] pt-2.5 sm:flex sm:flex-wrap sm:items-center lg:min-w-0 lg:flex-1 lg:flex-nowrap lg:border-t-0 lg:pt-0">
            <span className="col-span-2 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-[#9a5d52] sm:col-auto">
              2 · Invoice Import
            </span>
            <textarea
              value={invoiceText}
              onChange={(event) => setInvoiceText(event.target.value)}
              rows={1}
              placeholder="Paste CSV/TSV lines (SKU-001, Peach Serum, 12, 25.00, 2027-08-01)…"
              aria-label="Supplier invoice lines"
              className={`${input} col-span-2 h-9 min-h-9 w-full resize-none overflow-hidden py-1.5 leading-5 transition-[height] focus:h-20 focus:overflow-y-auto sm:min-w-[180px] sm:flex-1 lg:h-8 lg:min-h-8`}
            />
            <label className={`${btn} col-span-1 flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap py-2 text-center lg:py-1.5`}>
              Upload CSV/TXT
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
            <button
              type="button"
              disabled={!invoiceText.trim() || importingInvoice}
              onClick={importInvoice}
              className="col-span-1 shrink-0 whitespace-nowrap rounded-full bg-[#2e1520] px-3.5 py-2 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-40 lg:py-1.5"
            >
              {importingInvoice ? "Importing..." : "Match & Import"}
            </button>
            {importResult && (
              <span role="status" className="col-span-2 whitespace-nowrap rounded-full border border-[#a9d5b7] bg-[#e9f6ee] px-2.5 py-0.5 text-[11px] font-semibold text-[#1d5634] sm:col-auto">
                {importResult}
              </span>
            )}
          </div>
        </div>
      </section>

      {barcodeQuickScan && (
        <section className="rounded-2xl border border-[#dfc1b5]/60 bg-white px-3.5 py-3 shadow-xs lg:py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif text-lg italic text-[#9a5d52]">3 · Quick Barcode / Manual Add Row</h2>
            <div className="flex flex-wrap items-center gap-1.5">
              {lookupBusy && (
                <span role="status" className="inline-flex items-center gap-1.5 rounded-full border border-[#dfc1b5] bg-[#fdfaf8] px-2.5 py-0.5 text-[11px] font-medium text-[#9a5d52]">
                  <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-[#9a5d52]/30 border-t-[#9a5d52]" aria-hidden="true" />
                  Looking up product...
                </span>
              )}
              <button
                type="button"
                onClick={() => void handlePasteTitle()}
                title="Paste copied product title from clipboard"
                className="inline-flex items-center gap-1 rounded-full border border-[#dfc1b5] bg-[#fdfaf8] px-2.5 py-0.5 text-[11px] font-semibold text-[#4a2535] transition hover:border-[#9a5d52] hover:bg-[#fdf0eb]"
              >
                📋 Paste Title
              </button>
              {cleanBarcode(quickBarcode) && (
                <a
                  href={lookupStatus?.googleUrl || `https://www.google.com/search?q=${encodeURIComponent(cleanBarcode(quickBarcode))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-[#9a5d52] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#9a5d52] transition hover:bg-[#9a5d52] hover:text-white"
                >
                  Search Google ↗
                </a>
              )}
            </div>
          </div>

          <form onSubmit={(event) => void handleQuickAddSubmit(event)} className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:flex lg:flex-nowrap lg:items-end lg:gap-1.5">
            <div className="col-span-2 flex min-w-0 flex-col gap-1 sm:col-span-2 lg:w-38 xl:w-42">
              <span className={quickLabel}>BARCODE / SKU</span>
              <div className="flex items-center gap-1">
                <input
                  name="barcode"
                  autoComplete="off"
                  value={quickBarcode}
                  onChange={(event) => setQuickBarcode(stripGlvPrefix(event.currentTarget.value))}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      const cleaned = cleanBarcode(event.currentTarget.value);
                      if (cleaned) void resolveBarcodeLookup(cleaned, { openSheet: false, origin: "manual" });
                    }
                  }}
                  placeholder="Scan barcode"
                  aria-label="Scan barcode"
                  className={`${input} min-w-0 flex-1 py-2 lg:py-1.5`}
                />
                <label
                  title="Take Photo / Scan barcode (high-res rear camera)"
                  aria-label="Take Photo / Scan barcode"
                  className="inline-flex h-[34px] w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#9a5d52] bg-[#fdf0eb] text-sm text-[#2e1520] transition hover:bg-[#9a5d52] hover:text-white lg:h-[30px] lg:w-7"
                >
                  📷
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    hidden
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void handleScanPhotoFile(file);
                      event.target.value = "";
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => openCameraScanner(true)}
                  aria-label="Open live video scanner"
                  title="Live 1080p Camera Video / Manual Scanner"
                  className="inline-flex h-[34px] w-7 shrink-0 items-center justify-center rounded-lg border border-[#dfc1b5] bg-white text-xs text-[#6b5a56] transition hover:border-[#9a5d52] hover:text-[#2e1520] lg:h-[30px] lg:w-7"
                >
                  🎥
                </button>
              </div>
            </div>

            <label className="col-span-2 flex min-w-0 flex-col gap-1 sm:col-span-2 lg:min-w-[135px] lg:flex-1">
              <span className={quickLabel}>PRODUCT TITLE</span>
              <input
                ref={quickTitleRef}
                name="title"
                required
                value={quickTitle}
                onChange={(event) => setQuickTitle(event.currentTarget.value)}
                placeholder="Brand · Product title"
                aria-label="Product title"
                className={`${input} w-full py-2 lg:min-w-[135px] lg:py-1.5`}
              />
            </label>

            <div className="col-span-2 flex min-w-0 flex-col gap-1 sm:col-span-2 lg:w-32 xl:w-36">
              <span className={quickLabel}>PRODUCT IMAGE</span>
              <div className="flex items-center gap-1.5">
                {quickImage && !brokenImages[`quick-${quickImage}`] ? (
                  renderThumb(`quick-${quickImage}`, quickImage, quickTitle || "Product thumbnail", "h-[34px] w-[34px] min-w-[34px] shrink-0 rounded-lg border border-[#dfc1b5] bg-white p-0.5 lg:h-[30px] lg:w-[30px] lg:min-w-[30px]")
                ) : (
                  <span className="flex h-[34px] w-[34px] min-w-[34px] shrink-0 items-center justify-center rounded-lg border border-[#ead7cf] bg-[#fdfaf8] text-[9px] font-semibold text-[#9a5d52] lg:h-[30px] lg:w-[30px] lg:min-w-[30px]">
                    IMG
                  </span>
                )}
                <input
                  name="imageUrl"
                  value={quickImage}
                  onChange={(event) => setQuickImage(event.currentTarget.value)}
                  placeholder="Image URL (auto)"
                  aria-label="Product image URL"
                  className={`${input} min-w-0 flex-1 py-2 lg:py-1.5`}
                />
              </div>
            </div>

            <label className="col-span-2 flex min-w-0 flex-col gap-1 sm:col-span-2 lg:w-28 xl:w-32">
              <span className={quickLabel}>CATALOG LINK</span>
              <select
                name="productId"
                aria-label="Catalog link"
                value={quickProductId}
                onChange={(event) => {
                  const selectedId = event.target.value;
                  setQuickProductId(selectedId);
                  const numericId = Number(selectedId);
                  const linked = productById.get(numericId);
                  const value = economics[numericId]?.costPrice ?? linked?.costPrice;
                  setQuickCost(value == null ? "" : (value / 100).toFixed(2));
                  if (linked) {
                    const formattedTitle =
                      linked.brand && !linked.name.toLowerCase().includes(linked.brand.toLowerCase())
                        ? `${linked.brand} · ${linked.name}`
                        : linked.name;
                    if (!quickTitle.trim()) setQuickTitle(formattedTitle);
                    if (!quickBrand.trim()) setQuickBrand(linked.brand || "");
                    if (!quickImage.trim() && linked.image) setQuickImage(linked.image);
                  }
                }}
                className={`${input} w-full truncate py-2 lg:w-28 lg:py-1.5 xl:w-32`}
              >
                <option value="0">No catalog link</option>
                {list.map((product) => <option key={product.id} value={product.id}>{product.brand} · {product.name}</option>)}
              </select>
            </label>

            <label className="col-span-1 flex min-w-0 flex-col gap-1 lg:w-16 xl:w-20">
              <span className={quickLabel}>BOXES</span>
              <input
                ref={quickBoxesRef}
                name="boxes"
                type="number"
                value={quickBoxes}
                onChange={(event) => setQuickBoxes(event.currentTarget.value)}
                onWheel={(event) => event.currentTarget.blur()}
                min="0"
                placeholder="Boxes"
                aria-label="Boxes"
                className={`${input} w-full py-2 lg:w-16 lg:py-1.5 xl:w-20`}
              />
            </label>

            <label className="col-span-1 flex min-w-0 flex-col gap-1 lg:w-20">
              <span className={quickLabel}>UNITS/BOX</span>
              <input
                name="unitsPerBox"
                type="number"
                value={quickUnitsPerBox}
                onChange={(event) => setQuickUnitsPerBox(event.currentTarget.value)}
                onWheel={(event) => event.currentTarget.blur()}
                min="1"
                placeholder="Units/Box"
                aria-label="Units / Box"
                className={`${input} w-full py-2 lg:w-20 lg:py-1.5`}
              />
            </label>

            <label className="col-span-1 flex min-w-0 flex-col gap-1 lg:w-16 xl:w-20">
              <span className={quickLabel}>LOOSE</span>
              <input
                name="looseUnits"
                type="number"
                value={quickLoose}
                onChange={(event) => setQuickLoose(event.currentTarget.value)}
                onWheel={(event) => event.currentTarget.blur()}
                min="0"
                placeholder="Loose"
                aria-label="Loose"
                className={`${input} w-full py-2 lg:w-16 lg:py-1.5 xl:w-20`}
              />
            </label>

            <label className="col-span-1 flex min-w-0 flex-col gap-1 lg:w-20">
              <span className={quickLabel}>COST AED</span>
              <input
                id="quick-cost"
                name="costPrice"
                type="number"
                value={isGuest ? "" : quickCost}
                disabled={isGuest}
                onChange={(event) => setQuickCost(event.currentTarget.value)}
                onWheel={(event) => event.currentTarget.blur()}
                min="0"
                step="0.01"
                placeholder={isGuest ? "—" : "Cost AED"}
                aria-label="Cost AED"
                className={`${input} w-full py-2 lg:w-20 lg:py-1.5`}
              />
            </label>

            <label className="col-span-2 flex min-w-0 flex-col gap-1 sm:col-span-2 lg:w-28 xl:w-30">
              <span className={quickLabel}>EXPIRY</span>
              <input
                name="expiry"
                type="date"
                value={quickExpiry}
                onChange={(event) => setQuickExpiry(event.currentTarget.value)}
                aria-label="Expiry date"
                className={`${input} w-full py-2 lg:w-28 lg:py-1.5 xl:w-30`}
              />
            </label>

            <button
              type="submit"
              disabled={quickSubmitting}
              className="col-span-2 shrink-0 whitespace-nowrap rounded-full bg-[#2e1520] px-3.5 py-2.5 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-50 sm:col-span-2 lg:py-1.5"
            >
              {quickSubmitting ? "Saving..." : "Add / Sync"}
            </button>
          </form>

          {/* Auto-Lookup Result Preview Bar (Live Thumbnail + Brand + Paste Title + Search Google) */}
          {(lookupStatus || quickImage || quickBrand) && (
            <div
              role="status"
              className={`mt-2.5 flex flex-wrap items-center gap-2.5 rounded-xl border px-3 py-2 text-xs ${
                lookupStatus?.tone === "warn"
                  ? "border-[#e8c987] bg-[#fbf3dd] text-[#5b4310]"
                  : lookupStatus?.tone === "success"
                    ? "border-[#a9d5b7] bg-[#eef8f0] text-[#1d5634]"
                    : "border-[#ead7cf] bg-[#fdfaf8] text-[#4a2535]"
              }`}
            >
              {quickImage && !brokenImages[`lookup-${quickImage}`] && renderThumb(`lookup-${quickImage}`, quickImage, quickTitle || "Looked up product", "h-11 w-11 min-w-[44px] shrink-0 rounded-lg border border-[#dfc1b5] bg-white p-0.5")}
              {quickBrand && (
                <span className="rounded-full border border-[#dfc1b5] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#9a5d52]">
                  Brand: {quickBrand}
                </span>
              )}
              {lookupStatus && <span className="font-medium">{lookupStatus.message}</span>}
              {lookupStatus?.matchedBatchId && (
                <button
                  type="button"
                  onClick={() => scrollVisibleBatchIntoView(lookupStatus.matchedBatchId!)}
                  className="font-semibold underline underline-offset-4"
                >
                  Jump to row ↓
                </button>
              )}
              <button
                type="button"
                onClick={() => void handlePasteTitle()}
                className="inline-flex items-center gap-1 rounded-full border border-[#dfc1b5] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#4a2535] transition hover:border-[#9a5d52]"
              >
                📋 Paste Title
              </button>
              {lookupStatus?.googleUrl && (
                <a
                  href={lookupStatus.googleUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-[#9a5d52] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#9a5d52] transition hover:bg-[#9a5d52] hover:text-white"
                >
                  Search Google ↗
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  setLookupStatus(null);
                  setQuickBrand("");
                  setQuickImage("");
                }}
                aria-label="Dismiss lookup preview"
                className="ms-auto text-xs text-[#6b5a56] hover:text-[#2e1520]"
              >
                ×
              </button>
            </div>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-3 shadow-xs">
        <div className="grid grid-cols-2 items-center gap-2 px-1 pb-3 md:flex md:flex-wrap">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search title, brand, barcode, qty, expiry…"
            aria-label="Search warehouse batches"
            className={`${input} col-span-2 w-full py-2 md:max-w-xs md:w-72 md:py-1.5`}
          />
          <select
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as SortMode)}
            aria-label="Sort warehouse batches"
            className={`${input} col-span-1 py-2 md:py-1.5`}
          >
            <option value="default">Sort: Default</option>
            <option value="stock-desc">Stock: High → Low</option>
            <option value="stock-asc">Stock: Low → High</option>
            <option value="expiry-asc">Expiry: Soonest First</option>
          </select>
          <select
            value={brandFilter}
            onChange={(event) => setBrandFilter(event.target.value)}
            aria-label="Filter warehouse batches by brand"
            className={`${input} col-span-1 py-2 md:py-1.5`}
          >
            <option value="all">All Brands</option>
            {brands.map((brand) => <option key={brand} value={brand}>{brand}</option>)}
          </select>
          <div className="col-span-2 flex items-center justify-between gap-2 md:ms-auto md:w-auto">
            {(query || brandFilter !== "all" || sortBy !== "default") && (
              <button
                type="button"
                onClick={() => { setQuery(""); setBrandFilter("all"); setSortBy("default"); }}
                className="text-xs text-[#9a5d52] underline underline-offset-4"
              >
                Reset
              </button>
            )}
            <span className="ms-auto text-xs text-[#6b5a56]">{shown.length} of {batches.length} batches</span>
          </div>
        </div>

        {/* Mobile Touch-Friendly Product/Batch Cards (< md) */}
        <div className="space-y-3 md:hidden">
          {shown.map((batch) => {
            const isHidden = Boolean(batch.hidden);
            const isHighlighted = highlightedBatchId === batch.id;
            const tone = fefoExpiryTone(batch.expiry, fefoAlerts);
            const imgSrc = cleanImageUrl(batch.image) || productById.get(batch.productId)?.image || "";
            const units = warehouseUnits(batch);
            const costDraftKey = `${batch.id}:costPrice`;
            const costDisplay = costDraftKey in drafts ? drafts[costDraftKey] : batch.costPrice == null ? "" : (batch.costPrice / 100).toFixed(2);
            const expiryText = isHidden ? "Hidden / Locked" : formatExpiryRemaining(batch.expiry);

            return (
              <article
                key={batch.id}
                data-batch-id={batch.id}
                className={`space-y-2.5 rounded-xl border p-3.5 shadow-xs transition ${
                  isHidden ? "border-stone-200 bg-stone-50 opacity-60" : `bg-white ${tone.className}`
                } ${isHighlighted ? "ring-2 ring-[#9a5d52]" : ""}`}
              >
                {/* Header: 56x56 Thumbnail + Title + Barcode */}
                <div className="flex items-start gap-3">
                  {imgSrc ? (
                    renderThumb(`tbl-${imgSrc}`, imgSrc, batch.title, "h-14 w-14 min-w-[56px] shrink-0 rounded-lg border border-[#dfc1b5] bg-white p-1")
                  ) : (
                    <span className="flex h-14 w-14 min-w-[56px] shrink-0 items-center justify-center rounded-lg border border-[#dfc1b5] bg-white p-1 text-[10px] font-medium text-[#9a5d52]">
                      IMG
                    </span>
                  )}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <input
                      name="title"
                      disabled={isHidden}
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
                      aria-label="Product title"
                      className={`${input} w-full py-1.5 text-sm font-semibold`}
                    />
                    <input
                      name="barcode"
                      autoComplete="off"
                      disabled={isHidden}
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
                          const boxesInput = event.currentTarget.closest("[data-batch-id]")?.querySelector<HTMLInputElement>('input[name="boxes"]');
                          if (boxesInput && !boxesInput.disabled) {
                            boxesInput.focus();
                            boxesInput.select();
                          }
                        }
                      }}
                      placeholder="Barcode / EAN"
                      aria-label="Barcode"
                      className={`${input} w-full py-1.5 font-mono text-xs text-[#6b5a56]`}
                    />
                  </div>
                </div>

                {/* Metrics Row: Expiry Badge + Total Units + Stock Value */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#ead7cf]/80 bg-white/80 px-2.5 py-1.5 text-xs">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#f7f1ee] px-2.5 py-0.5 text-[11px] font-semibold text-[#9a5d52]">
                    {expiryText}
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="tabular-nums font-bold text-[#2e1520]">
                      Total: {units.toLocaleString("en-US")}
                    </span>
                    <span className={`tabular-nums font-semibold ${isHidden ? "line-through text-stone-400" : "text-[#9a5d52]"}`}>
                      {isGuest ? "—" : money(stockValue(batch))}
                    </span>
                  </div>
                </div>

                {/* Thumb-Friendly Numeric Inputs Grid */}
                <div className="grid grid-cols-2 gap-2">
                  {QTY_FIELDS.map((field) => {
                    const draftKey = `${batch.id}:${field}`;
                    const displayValue = draftKey in drafts ? drafts[draftKey] : String(batch[field]);
                    const labelText = field === "boxes" ? "BOXES" : field === "unitsPerBox" ? "UNITS/BOX" : "LOOSE";
                    return (
                      <label key={field} className="flex flex-col gap-0.5">
                        <span className={quickLabel}>{labelText}</span>
                        <input
                          name={field}
                          type="number"
                          disabled={isHidden}
                          onWheel={(event) => event.currentTarget.blur()}
                          min={field === "unitsPerBox" ? 1 : 0}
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
                          className={`${input} h-10 w-full text-sm font-semibold tabular-nums`}
                        />
                      </label>
                    );
                  })}

                  <label className="flex flex-col gap-0.5">
                    <span className={quickLabel}>COST AED</span>
                    <input
                      name="costPrice"
                      type="number"
                      disabled={isHidden || isGuest}
                      onWheel={(event) => event.currentTarget.blur()}
                      min="0"
                      step="0.01"
                      value={isGuest ? "" : costDisplay}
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
                      placeholder="0.00"
                      className={`${input} h-10 w-full text-sm font-semibold tabular-nums`}
                    />
                  </label>
                </div>

                {/* Expiry Date + Card Actions */}
                <div className="flex flex-wrap items-end justify-between gap-2 border-t border-[#ead7cf]/70 pt-2">
                  <label className="flex min-w-[145px] flex-1 flex-col gap-0.5">
                    <span className={quickLabel}>EXPIRY DATE</span>
                    <input
                      name="expiry"
                      type="date"
                      disabled={isHidden}
                      value={batch.expiry}
                      onFocus={() => handleRowFocus(batch.id)}
                      onChange={(event) => editBatch(batch.id, { expiry: event.target.value })}
                      onBlur={(event) => handleFieldBlur(batch.id, event)}
                      className={`${input} h-9 w-full text-xs`}
                    />
                  </label>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleHidden(batch.id)}
                      aria-pressed={isHidden}
                      aria-label={isHidden ? "Unlock and unhide batch" : "Hide and lock batch"}
                      className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition ${
                        isHidden
                          ? "border-stone-700 bg-stone-700 text-white"
                          : "border-[#dfc1b5] bg-white text-[#4a2535]"
                      }`}
                    >
                      {isHidden ? "Unlock" : "Hide/Lock"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateBatch(batch)}
                      aria-label="Duplicate batch"
                      title="Duplicate batch"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#dfc1b5] bg-white text-sm text-[#9a5d52]"
                    >
                      ⧉
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteBatch(batch.id)}
                      aria-label="Delete batch"
                      title="Delete batch"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#f1d2ce] bg-white text-base leading-none text-[#b2453a]"
                    >
                      ×
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
          {!shown.length && (
            <p className="py-8 text-center text-sm text-[#6b5a56]">
              {batches.length === 0
                ? "No warehouse batches yet. Pull from store products or scan a barcode above."
                : "No warehouse batches match the current search or filter."}
            </p>
          )}
        </div>

        {/* Desktop Table (md: and up — untouched) */}
        <div
          onScroll={() => { if (hoverPreview) setHoverPreview(null); }}
          className="hidden overflow-x-auto rounded-xl md:block"
        >
          <table className="w-full min-w-0 table-auto text-left text-xs">
            <thead className="sticky top-0 z-20 bg-[#faf6f4] text-[10px] uppercase tracking-wider text-[#9a5d52] shadow-xs">
              <tr>
                {TABLE_HEADERS.map((label) => (
                  <th
                    key={label}
                    className={`sticky top-0 z-20 whitespace-nowrap bg-[#faf6f4] px-2 py-2 font-semibold ${label === "IMG" ? "w-20 min-w-[80px]" : ""}`}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((batch) => {
                const isHidden = Boolean(batch.hidden);
                const isHighlighted = highlightedBatchId === batch.id;
                const tone = fefoExpiryTone(batch.expiry, fefoAlerts);
                const imgSrc = cleanImageUrl(batch.image) || productById.get(batch.productId)?.image || "";
                const costDraftKey = `${batch.id}:costPrice`;
                const costDisplay = costDraftKey in drafts ? drafts[costDraftKey] : batch.costPrice == null ? "" : (batch.costPrice / 100).toFixed(2);
                return (
                  <tr
                    key={batch.id}
                    data-batch-id={batch.id}
                    className={`border-t align-middle transition-opacity ${isHidden ? "border-stone-200 bg-stone-50 opacity-60" : tone.className} ${isHighlighted ? "ring-2 ring-inset ring-[#9a5d52]" : ""}`}
                  >
                    <td className="w-20 min-w-[80px] px-2 py-1.5">
                      {imgSrc ? (
                        <div
                          onMouseEnter={(event) => showZoomPreview(event.currentTarget, imgSrc, batch.title)}
                          onMouseLeave={() => setHoverPreview(null)}
                          className="group relative inline-flex cursor-zoom-in"
                        >
                          {renderThumb(`mob-${imgSrc}`, imgSrc, batch.title, "w-16 h-16 min-w-[64px] shrink-0 rounded-lg bg-white border border-[#dfc1b5] p-1 transition group-hover:border-[#9a5d52] group-hover:shadow-xs")}
                        </div>
                      ) : (
                        <span className="flex w-16 h-16 min-w-[64px] shrink-0 items-center justify-center rounded-lg border border-[#dfc1b5] bg-white p-1 text-[10px] font-medium text-[#9a5d52]">
                          IMG
                        </span>
                      )}
                    </td>
                    <td className="w-full px-2 py-1.5">
                      <input
                        name="title"
                        disabled={isHidden}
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
                        disabled={isHidden}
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
                            if (boxesInput && !boxesInput.disabled) {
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
                            disabled={isHidden}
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
                        disabled={isHidden}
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
                      <span className="mt-1 block text-[9px] font-medium">
                        {isHidden ? "Hidden / Locked" : formatExpiryRemaining(batch.expiry)}
                      </span>
                    </td>
                    <td className="w-20 whitespace-nowrap px-2 py-1.5">
                      <input
                        name="costPrice"
                        type="number"
                        disabled={isHidden || isGuest}
                        onWheel={(event) => event.currentTarget.blur()}
                        min="0"
                        step="0.01"
                        value={isGuest ? "" : costDisplay}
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
                    <td className={`w-28 whitespace-nowrap px-2 py-1.5 font-semibold tabular-nums ${isHidden ? "line-through text-stone-400" : "text-[#2e1520]"}`}>
                      {isGuest ? "—" : money(stockValue(batch))}
                    </td>
                    <td className="w-24 whitespace-nowrap px-2 py-1.5 text-center">
                      <div className="inline-flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleToggleHidden(batch.id)}
                          aria-pressed={isHidden}
                          aria-label={isHidden ? "Unlock and unhide batch" : "Hide and lock batch"}
                          title={isHidden ? "Hidden / Locked — click to unlock & unhide" : "Hide / Lock batch (disable edits & exclude from valuation/export)"}
                          className={`inline-flex h-6 w-6 items-center justify-center rounded border transition ${
                            isHidden
                              ? "border-stone-700 bg-stone-700 text-white hover:bg-[#2e1520]"
                              : "border-[#dfc1b5] bg-white text-[#6b5a56] hover:border-[#9a5d52] hover:bg-[#fdf0eb] hover:text-[#2e1520]"
                          }`}
                        >
                          {isHidden ? (
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <rect x="4" y="11" width="16" height="10" rx="2" />
                              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                            </svg>
                          ) : (
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                              <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                              <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                              <line x1="1" y1="1" x2="23" y2="23" />
                            </svg>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicateBatch(batch)}
                          aria-label="Duplicate batch"
                          title="Duplicate batch to log a new shipment / lot"
                          className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#dfc1b5] bg-white text-xs text-[#9a5d52] transition hover:border-[#9a5d52] hover:bg-[#fdf0eb]"
                        >
                          ⧉
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBatch(batch.id)}
                          aria-label="Delete batch"
                          title="Delete batch"
                          className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#f1d2ce] bg-white text-sm leading-none text-[#b2453a] transition hover:border-[#b2453a] hover:bg-[#fdecea]"
                        >
                          ×
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!shown.length && (
            <p className="p-8 text-center text-sm text-[#6b5a56]">
              {batches.length === 0
                ? "No warehouse batches yet. Pull from store products or import a supplier invoice above."
                : "No warehouse batches match the current search or filter."}
            </p>
          )}
        </div>
      </section>

      {/* 180×180px Floating Zoom Magnifier Preview */}
      {hoverPreview && (
        <div
          aria-hidden="true"
          style={{ top: hoverPreview.top, left: hoverPreview.left }}
          className="pointer-events-none fixed z-[60] flex h-[180px] w-[180px] items-center justify-center rounded-2xl border border-[#dfc1b5] bg-white p-2 shadow-2xl ring-1 ring-[#2e1520]/10"
        >
          {imageStages[`hover-${hoverPreview.src}`] === "failed" ? (
            <span role="img" aria-label="No product image" className="flex h-full w-full items-center justify-center rounded-xl bg-white text-[#9a5d52]">
              <svg width="40%" height="40%" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 8.5 12 3 3 8.5v7L12 21l9-5.5v-7Z" /><path d="M3 8.5 12 14l9-5.5" /><path d="M12 14v7" /></svg>
            </span>
          ) : (
            <img
              src={imageStages[`hover-${hoverPreview.src}`] === "proxy" ? imageProxyUrl(hoverPreview.src) : hoverPreview.src}
              alt={hoverPreview.title}
              referrerPolicy="no-referrer"
              loading="lazy"
              decoding="async"
              onError={() => handleImageError(`hover-${hoverPreview.src}`, hoverPreview.src)}
              className="h-full w-full rounded-xl bg-white object-contain"
            />
          )}
        </div>
      )}

      {/* Hidden Native Camera Input for 1-Tap "Save & Scan Next 📷" Continuation */}
      <input
        ref={scanNextPhotoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void handleScanPhotoFile(file);
          event.target.value = "";
        }}
      />

      {/* Floating Quick-Scan Button (Bottom-Right — Zero Scrolling Back to Top) */}
      {barcodeQuickScan && (
        <div className="fixed bottom-20 right-4 z-40 flex items-center overflow-hidden rounded-full border border-[#9a5d52]/40 bg-[#2e1520] text-white shadow-xl ring-2 ring-white/85 lg:bottom-6">
          <label
            title="Take Photo / Scan barcode immediately"
            className="inline-flex cursor-pointer items-center gap-2 px-4 py-2.5 text-xs font-semibold tracking-wide transition hover:bg-[#432030] active:scale-[0.99]"
          >
            {photoDecoding ? (
              <>
                <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/35 border-t-white" aria-hidden="true" />
                <span>Decoding…</span>
              </>
            ) : (
              <span>📷 Scan</span>
            )}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              disabled={photoDecoding}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void handleScanPhotoFile(file);
                event.target.value = "";
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => openCameraScanner(false)}
            aria-label="Open scanner options and live camera"
            title="Live 1080p Camera / Manual Barcode Entry"
            className="border-s border-white/20 px-3 py-2.5 text-xs text-white/90 transition hover:bg-[#432030]"
          >
            🎥
          </button>
        </div>
      )}

      {/* Instant In-Place Scan Result Sheet */}
      {scanSheet && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#2e1520]/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => { if (!scanSheetSaving) resetAllScanAndSearchState(); }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="instant-scan-sheet-title"
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[#dfc1b5] bg-white p-4 shadow-2xl sm:w-[95vw] sm:rounded-2xl sm:p-5"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#f1e4df] pb-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                      scanSheet.loading
                        ? "bg-[#f7f1ee] text-[#9a5d52]"
                        : scanSheet.mode === "existing"
                          ? "border border-[#a9d5b7] bg-[#e9f6ee] text-[#1d5634]"
                          : "border border-[#dfc1b5] bg-[#fdf0eb] text-[#9a5d52]"
                    }`}
                  >
                    {scanSheet.sourceLabel}
                  </span>
                  <span className="rounded bg-[#f7f1ee] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#4a2535]">
                    {scanSheet.code}
                  </span>
                </div>
                <h2 id="instant-scan-sheet-title" className="mt-1 font-serif text-xl italic text-[#9a5d52]">
                  {scanSheet.loading
                    ? "Looking Up Scanned Barcode…"
                    : scanSheet.mode === "existing"
                      ? "Quick Stock Update"
                      : "Add New Scanned Product"}
                </h2>
              </div>
              <button
                type="button"
                disabled={scanSheetSaving}
                onClick={() => resetAllScanAndSearchState()}
                aria-label="Close scan result sheet"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#dfc1b5] text-lg leading-none text-[#2e1520] hover:border-[#9a5d52]"
              >
                ×
              </button>
            </div>

            {scanSheet.loading ? (
              <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
                <span className="inline-block h-7 w-7 animate-spin rounded-full border-3 border-[#dfc1b5] border-t-[#9a5d52]" aria-hidden="true" />
                <p className="text-xs font-medium text-[#6b5a56]">
                  Searching Open Food Facts, Open Beauty Facts, Open Products Facts, UPCitemdb &amp; global web registries…
                </p>
              </div>
            ) : scanSheet.mode === "existing" ? (
              <div className="mt-3.5 space-y-3.5">
                {/* Existing Product Card Summary */}
                <div className="flex items-center gap-3 rounded-xl border border-[#ead7cf] bg-[#fdfaf8] p-3">
                  {scanSheet.imageUrl ? (
                    renderThumb(`sheet1-${scanSheet.imageUrl}`, scanSheet.imageUrl, scanSheet.title, "h-16 w-16 min-w-[64px] shrink-0 rounded-lg border border-[#dfc1b5] bg-white p-1")
                  ) : (
                    <span className="flex h-16 w-16 min-w-[64px] shrink-0 items-center justify-center rounded-lg border border-[#dfc1b5] bg-white text-[10px] font-semibold text-[#9a5d52]">
                      IMG
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    {scanSheet.brand && (
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#9a5d52]">
                        {scanSheet.brand}
                      </span>
                    )}
                    <p className="line-clamp-2 text-sm font-semibold text-[#2e1520]">{scanSheet.title}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#2e1520] px-2.5 py-0.5 tabular-nums text-[11px] font-semibold text-white">
                        Current Stock: {scanSheet.currentStock.toLocaleString("en-US")} units
                      </span>
                      <span className="tabular-nums text-[11px] font-semibold text-[#1d5634]">
                        +{Math.max(0, Math.round(Number(scanSheet.boxes) || 0)) * Math.max(1, Math.round(Number(scanSheet.unitsPerBox) || 1)) + Math.max(0, Math.round(Number(scanSheet.looseUnits) || 0))} →{" "}
                        {(
                          scanSheet.currentStock +
                          Math.max(0, Math.round(Number(scanSheet.boxes) || 0)) * Math.max(1, Math.round(Number(scanSheet.unitsPerBox) || 1)) +
                          Math.max(0, Math.round(Number(scanSheet.looseUnits) || 0))
                        ).toLocaleString("en-US")} total
                      </span>
                    </div>
                  </div>
                </div>

                {/* Quick +1 Box / +1 Unit Tap Buttons */}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setScanSheet((prev) =>
                        prev ? { ...prev, boxes: String(Math.max(0, Math.round(Number(prev.boxes) || 0)) + 1) } : prev,
                      )
                    }
                    className="rounded-xl border border-[#9a5d52] bg-[#fdf0eb] py-2.5 text-xs font-semibold text-[#2e1520] transition hover:bg-[#9a5d52] hover:text-white active:scale-[0.98]"
                  >
                    +1 Box
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setScanSheet((prev) =>
                        prev ? { ...prev, looseUnits: String(Math.max(0, Math.round(Number(prev.looseUnits) || 0)) + 1) } : prev,
                      )
                    }
                    className="rounded-xl border border-[#9a5d52] bg-[#fdf0eb] py-2.5 text-xs font-semibold text-[#2e1520] transition hover:bg-[#9a5d52] hover:text-white active:scale-[0.98]"
                  >
                    +1 Unit
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setScanSheet((prev) => (prev ? { ...prev, boxes: "0", looseUnits: "0" } : prev))
                    }
                    className="rounded-xl border border-[#dfc1b5] bg-white py-2.5 text-xs font-medium text-[#6b5a56] transition hover:border-[#9a5d52] hover:text-[#2e1520]"
                  >
                    Reset Qty
                  </button>
                </div>

                {/* Custom Quantity, Expiry & Cost Inputs */}
                <div className="grid grid-cols-3 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className={quickLabel}>ADD BOXES</span>
                    <input
                      type="number"
                      min="0"
                      value={scanSheet.boxes}
                      onChange={(event) => setScanSheet((prev) => (prev ? { ...prev, boxes: event.target.value } : prev))}
                      className={`${input} h-10 text-sm font-semibold tabular-nums`}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className={quickLabel}>UNITS / BOX</span>
                    <input
                      type="number"
                      min="1"
                      value={scanSheet.unitsPerBox}
                      onChange={(event) => setScanSheet((prev) => (prev ? { ...prev, unitsPerBox: event.target.value } : prev))}
                      className={`${input} h-10 text-sm font-semibold tabular-nums`}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className={quickLabel}>ADD LOOSE</span>
                    <input
                      type="number"
                      min="0"
                      value={scanSheet.looseUnits}
                      onChange={(event) => setScanSheet((prev) => (prev ? { ...prev, looseUnits: event.target.value } : prev))}
                      className={`${input} h-10 text-sm font-semibold tabular-nums`}
                    />
                  </label>
                  <label className="col-span-2 flex flex-col gap-1">
                    <span className={quickLabel}>EXPIRY DATE</span>
                    <input
                      type="date"
                      value={scanSheet.expiry}
                      onChange={(event) => setScanSheet((prev) => (prev ? { ...prev, expiry: event.target.value } : prev))}
                      className={`${input} h-10 text-xs`}
                    />
                  </label>
                  <label className="col-span-1 flex flex-col gap-1">
                    <span className={quickLabel}>COST AED</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder={isGuest ? "—" : "Cost AED"}
                      value={scanSheet.costAed}
                      onChange={(event) => setScanSheet((prev) => (prev ? { ...prev, costAed: event.target.value } : prev))}
                      className={`${input} h-10 text-sm font-semibold tabular-nums`}
                    />
                  </label>
                </div>

                {/* Primary Save & Scan Next + Spot-Check Skip CTA */}
                <div className="flex flex-col gap-2 border-t border-[#f1e4df] pt-3 sm:flex-row-reverse sm:flex-wrap">
                  <button
                    type="button"
                    disabled={scanSheetSaving}
                    onClick={() => handleSaveScanSheet(true)}
                    className="flex-1 whitespace-nowrap rounded-full bg-[#2e1520] px-5 py-3 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 disabled:opacity-50"
                  >
                    Save &amp; Scan Next 📷
                  </button>
                  <button
                    type="button"
                    disabled={scanSheetSaving}
                    onClick={() => handleSaveScanSheet(false)}
                    className="whitespace-nowrap rounded-full border border-[#9a5d52] bg-white px-4 py-2.5 text-xs font-semibold text-[#9a5d52] transition hover:bg-[#fdf0eb] disabled:opacity-50"
                  >
                    Save &amp; Done
                  </button>
                  <button
                    type="button"
                    disabled={scanSheetSaving}
                    onClick={handleSkipAndScanNext}
                    className="whitespace-nowrap rounded-full border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                  >
                    Scan Next (No Save) 📷
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-3.5 space-y-3.5">
                {/* Auto-Populated Barcode + Title + Product Image (Live Thumbnail Preview) + Paste Title / Search Google */}
                <div className="space-y-2.5 rounded-xl border border-[#ead7cf] bg-[#fdfaf8] p-3">
                  <div className="flex items-start gap-3">
                    {scanSheet.imageUrl && !brokenImages[`sheet2-${scanSheet.imageUrl}`] ? (
                      renderThumb(`sheet2-${scanSheet.imageUrl}`, scanSheet.imageUrl, scanSheet.title || "Scanned product", "h-16 w-16 min-w-[64px] shrink-0 rounded-lg border border-[#dfc1b5] bg-white p-1")
                    ) : (
                      <span className="flex h-16 w-16 min-w-[64px] shrink-0 items-center justify-center rounded-lg border border-[#dfc1b5] bg-white text-[10px] font-semibold text-[#9a5d52]">
                        IMG
                      </span>
                    )}
                    <div className="min-w-0 flex-1 space-y-2">
                      <label className="block">
                        <span className={quickLabel}>BARCODE / EAN / ITF-14</span>
                        <input
                          name="barcode"
                          value={scanSheet.code}
                          onChange={(event) => {
                            const nextCode = stripGlvPrefix(event.target.value);
                            setQuickBarcode(nextCode);
                            setScanSheet((prev) => (prev ? { ...prev, code: nextCode } : prev));
                          }}
                          placeholder="Scanned barcode…"
                          className={`${input} mt-0.5 w-full py-1.5 font-mono text-xs font-semibold`}
                        />
                      </label>
                      <label className="block">
                        <span className={quickLabel}>PRODUCT TITLE (BRAND · PRODUCT NAME)</span>
                        <input
                          name="title"
                          value={scanSheet.title}
                          onChange={(event) => {
                            const nextTitle = event.target.value;
                            setQuickTitle(nextTitle);
                            setScanSheet((prev) => (prev ? { ...prev, title: nextTitle } : prev));
                          }}
                          placeholder="Auto-filled or paste product title…"
                          className={`${input} mt-0.5 w-full py-2 text-xs font-semibold`}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="block">
                      <span className={quickLabel}>PRODUCT IMAGE URL (LIVE PREVIEW)</span>
                      <input
                        name="imageUrl"
                        value={scanSheet.imageUrl}
                        onChange={(event) => {
                          const nextImg = event.target.value;
                          setQuickImage(nextImg);
                          setScanSheet((prev) => (prev ? { ...prev, imageUrl: nextImg } : prev));
                        }}
                        placeholder="https://… (auto-filled when available)"
                        className={`${input} mt-0.5 w-full py-1.5 text-xs`}
                      />
                    </label>
                    <label className="block">
                      <span className={quickLabel}>BRAND (OPTIONAL)</span>
                      <input
                        value={scanSheet.brand}
                        onChange={(event) => {
                          const nextBrand = event.target.value;
                          setQuickBrand(nextBrand);
                          setScanSheet((prev) => (prev ? { ...prev, brand: nextBrand } : prev));
                        }}
                        placeholder="e.g. Ferrero, Optimum Nutrition, ANUA"
                        className={`${input} mt-0.5 w-full py-1.5 text-xs`}
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => void handlePasteTitle()}
                      className="inline-flex h-[30px] items-center gap-1 rounded-full border border-[#dfc1b5] bg-white px-3 text-[11px] font-semibold text-[#4a2535] transition hover:border-[#9a5d52] hover:bg-[#fdf0eb]"
                    >
                      📋 Paste Title
                    </button>
                    <a
                      href={scanSheet.googleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-[30px] items-center gap-1 rounded-full border border-[#9a5d52] bg-white px-3 text-[11px] font-semibold text-[#9a5d52] transition hover:bg-[#9a5d52] hover:text-white"
                    >
                      Search Google ↗
                    </a>
                  </div>
                </div>

                {/* Quick Batch Inputs for New Item */}
                <div className="grid grid-cols-3 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className={quickLabel}>BOXES</span>
                    <input
                      type="number"
                      min="0"
                      placeholder="Boxes"
                      value={scanSheet.boxes}
                      onChange={(event) => setScanSheet((prev) => (prev ? { ...prev, boxes: event.target.value } : prev))}
                      className={`${input} h-10 text-sm font-semibold tabular-nums`}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className={quickLabel}>UNITS / BOX</span>
                    <input
                      type="number"
                      min="1"
                      placeholder="Units/Box"
                      value={scanSheet.unitsPerBox}
                      onChange={(event) => setScanSheet((prev) => (prev ? { ...prev, unitsPerBox: event.target.value } : prev))}
                      className={`${input} h-10 text-sm font-semibold tabular-nums`}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className={quickLabel}>LOOSE</span>
                    <input
                      type="number"
                      min="0"
                      placeholder="Loose"
                      value={scanSheet.looseUnits}
                      onChange={(event) => setScanSheet((prev) => (prev ? { ...prev, looseUnits: event.target.value } : prev))}
                      className={`${input} h-10 text-sm font-semibold tabular-nums`}
                    />
                  </label>
                  <label className="col-span-2 flex flex-col gap-1">
                    <span className={quickLabel}>EXPIRY DATE</span>
                    <input
                      type="date"
                      value={scanSheet.expiry}
                      onChange={(event) => setScanSheet((prev) => (prev ? { ...prev, expiry: event.target.value } : prev))}
                      className={`${input} h-10 text-xs`}
                    />
                  </label>
                  <label className="col-span-1 flex flex-col gap-1">
                    <span className={quickLabel}>COST AED</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder={isGuest ? "—" : "Cost AED"}
                      value={scanSheet.costAed}
                      onChange={(event) => setScanSheet((prev) => (prev ? { ...prev, costAed: event.target.value } : prev))}
                      className={`${input} h-10 text-sm font-semibold tabular-nums`}
                    />
                  </label>
                </div>

                {/* Primary Add to Warehouse & Scan Next + Spot-Check Skip CTA */}
                <div className="flex flex-col gap-2 border-t border-[#f1e4df] pt-3 sm:flex-row-reverse sm:flex-wrap">
                  <button
                    type="button"
                    disabled={scanSheetSaving}
                    onClick={() => handleSaveScanSheet(true)}
                    className="flex-1 whitespace-nowrap rounded-full bg-[#2e1520] px-5 py-3 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 disabled:opacity-50"
                  >
                    Add to Warehouse &amp; Scan Next 📷
                  </button>
                  <button
                    type="button"
                    disabled={scanSheetSaving}
                    onClick={() => handleSaveScanSheet(false)}
                    className="whitespace-nowrap rounded-full border border-[#9a5d52] bg-white px-4 py-2.5 text-xs font-semibold text-[#9a5d52] transition hover:bg-[#fdf0eb] disabled:opacity-50"
                  >
                    Add &amp; Done
                  </button>
                  <button
                    type="button"
                    disabled={scanSheetSaving}
                    onClick={handleSkipAndScanNext}
                    className="whitespace-nowrap rounded-full border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                  >
                    Scan Next (No Save) 📷
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Scanner Modal: Primary Native Camera Photo Capture + Secondary 1080p Continuous-Focus Live Video */}
      {scannerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2e1520]/65 p-3 backdrop-blur-xs sm:p-4"
          onClick={closeCameraScanner}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="camera-barcode-scanner-title"
            className="max-h-[90vh] w-[95vw] max-w-md overflow-y-auto rounded-2xl border border-[#dfc1b5] bg-white p-4 shadow-2xl sm:p-5"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#f1e4df] pb-3">
              <div>
                <h2 id="camera-barcode-scanner-title" className="font-serif text-2xl italic text-[#9a5d52]">
                  Barcode Scanner
                </h2>
                <p className="mt-0.5 text-xs text-[#6b5a56]">
                  Use native high-res camera capture for crisp autofocus on curved bottles, or switch to live 1080p video.
                </p>
              </div>
              <button
                type="button"
                onClick={closeCameraScanner}
                aria-label="Close camera scanner"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#dfc1b5] text-lg leading-none text-[#2e1520] hover:border-[#9a5d52]"
              >
                ×
              </button>
            </div>

            <div className="mt-3.5 space-y-3">
              {/* Primary Fast Action: Native High-Res Camera Photo Capture */}
              <label className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#2e1520] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-90">
                {photoDecoding ? (
                  <>
                    <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/35 border-t-white" aria-hidden="true" />
                    <span>Decoding High-Res Photo…</span>
                  </>
                ) : (
                  <span>📷 Take Photo / Scan (Primary Fast Autofocus)</span>
                )}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  hidden
                  disabled={photoDecoding}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleScanPhotoFile(file);
                    event.target.value = "";
                  }}
                />
              </label>

              {/* Secondary Option: Live 1920x1080 Continuous-Focus Video */}
              <div className="rounded-xl border border-[#ead7cf] bg-[#fdfaf8] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#4a2535]">
                    Secondary · Live Camera Video (1080p Continuous Focus)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setScannerError("");
                      if (liveVideoEnabled) {
                        stopCameraStream();
                        setLiveVideoEnabled(false);
                        setScannerStatus("");
                      } else {
                        setScannerStatus("Starting 1080p continuous-autofocus camera…");
                        setLiveVideoEnabled(true);
                      }
                    }}
                    className="rounded-full border border-[#9a5d52] bg-white px-3 py-1 text-[11px] font-semibold text-[#9a5d52] transition hover:bg-[#9a5d52] hover:text-white"
                  >
                    {liveVideoEnabled ? "Stop Video" : "Start Live Video"}
                  </button>
                </div>

                {liveVideoEnabled && (
                  <div className="mt-2.5 space-y-2">
                    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-[#2e1520] bg-black">
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="h-full w-full object-cover"
                      />
                      <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center p-5">
                        <div className="h-24 w-full max-w-[240px] rounded-xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]">
                          <div className="mt-11 h-0.5 w-full bg-[#e65c4f]/90" />
                        </div>
                      </div>
                    </div>
                    {scannerStatus && (
                      <p role="status" className="text-center text-xs font-medium text-[#1d5634]">
                        {scannerStatus}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {scannerError && (
                <div role="alert" className="rounded-xl border border-[#e8c987] bg-[#fbf3dd] p-3 text-xs leading-5 text-[#5b4310]">
                  {scannerError}
                </div>
              )}

              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const cleaned = cleanBarcode(scannerManualCode);
                  if (!cleaned) return;
                  closeCameraScanner();
                  void resolveBarcodeLookup(cleaned, { openSheet: true, origin: "manual" });
                }}
                className="flex gap-2 border-t border-[#f1e4df] pt-3"
              >
                <input
                  value={scannerManualCode}
                  onChange={(event) => setScannerManualCode(stripGlvPrefix(event.target.value))}
                  placeholder="Or type / scan EAN-13 barcode…"
                  aria-label="Manual barcode entry"
                  className={`${input} min-w-0 flex-1 py-2 font-mono text-xs`}
                />
                <button
                  type="submit"
                  disabled={!cleanBarcode(scannerManualCode)}
                  className="shrink-0 rounded-full bg-[#2e1520] px-4 py-2 text-xs font-medium text-white disabled:opacity-40"
                >
                  Look Up
                </button>
              </form>
            </div>
          </section>
        </div>
      )}

      {/* Interactive Store Product Picker Modal */}
      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2e1520]/60 p-3 backdrop-blur-xs sm:p-4"
          onClick={closeStorePicker}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="store-product-picker-title"
            className="flex max-h-[90vh] w-[95vw] max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#dfc1b5] bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#f1e4df] px-5 py-4">
              <div>
                <h2 id="store-product-picker-title" className="font-serif text-2xl italic text-[#9a5d52]">
                  Store Product Picker
                </h2>
                <p className="mt-0.5 text-xs text-[#6b5a56]">
                  Select store catalog products to import into Warehouse Inventory. Products already in warehouse remain unchecked by default.
                </p>
              </div>
              <button
                type="button"
                disabled={importingPicker}
                onClick={closeStorePicker}
                aria-label="Close Store Product Picker"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#dfc1b5] text-lg leading-none text-[#2e1520] transition hover:border-[#9a5d52] hover:bg-[#fdf0eb] disabled:opacity-40"
              >
                ×
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-b border-[#f1e4df] bg-[#fdfaf8] px-5 py-3">
              <input
                ref={pickerSearchRef}
                value={pickerQuery}
                onChange={(event) => setPickerQuery(event.target.value)}
                placeholder="Search by title, brand, or barcode..."
                aria-label="Search store products"
                className={`${input} min-w-[220px] flex-1 py-2`}
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={selectNewOnly}
                  className="rounded-full border border-[#9a5d52] bg-white px-3 py-1.5 text-xs font-medium text-[#9a5d52] transition hover:bg-[#9a5d52] hover:text-white"
                >
                  Select New Only
                </button>
                <button
                  type="button"
                  onClick={selectAllPicker}
                  className="rounded-full border border-[#dfc1b5] bg-white px-3 py-1.5 text-xs font-medium text-[#4a2535] transition hover:border-[#9a5d52] hover:bg-[#fdf0eb]"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={clearPickerSelection}
                  className="rounded-full border border-[#dfc1b5] bg-white px-3 py-1.5 text-xs font-medium text-[#6b5a56] transition hover:border-[#9a5d52] hover:text-[#2e1520]"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-[#f1e4df] px-5">
              {filteredPickerItems.length === 0 ? (
                <p className="py-12 text-center text-sm text-[#6b5a56]">
                  No store catalog products match your search.
                </p>
              ) : (
                filteredPickerItems.map((item) => {
                  const checked = pickerSelected.has(item.product.id);
                  return (
                    <label
                      key={item.product.id}
                      className={`flex cursor-pointer items-center gap-3 py-2.5 transition hover:bg-[#fdfaf8] ${checked ? "bg-[#fdf0eb]/50" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={importingPicker}
                        onChange={() => togglePickerProduct(item.product.id)}
                        className="h-4 w-4 shrink-0 accent-[#9a5d52]"
                      />
                      {item.product.image ? (
                        renderThumb(`opt-${item.product.image}`, item.product.image, item.product.name, "h-11 w-11 min-w-[44px] shrink-0 rounded-lg border border-[#ead7cf] bg-white p-0.5")
                      ) : (
                        <span className="flex h-11 w-11 min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-[#ead7cf] bg-white text-[9px] font-medium text-[#9a5d52]">
                          IMG
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-xs font-semibold text-[#2e1520]">{item.product.name}</span>
                          {item.inWarehouse && (
                            <span className="shrink-0 rounded-full border border-[#dfc1b5] bg-[#f7f1ee] px-2.5 py-0.5 text-[10px] font-semibold text-[#7a4b42]">
                              Already in Warehouse
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-[#6b5a56]">
                          {item.product.brand || "Glova"}{item.product.size ? ` · ${item.product.size}` : ""}{item.product.category ? ` · ${item.product.category}` : ""}
                        </p>
                      </div>
                      <div className="shrink-0 text-end">
                        <span className="block font-mono text-[11px] text-[#4a2535]">
                          Barcode: {item.rawBarcode}
                        </span>
                        <span className="mt-0.5 block tabular-nums text-[11px] font-medium text-[#6b5a56]">
                          {isGuest ? "Cost: —" : item.costPrice !== null ? `Cost: ${money(item.costPrice)}` : "Cost: —"}
                        </span>
                      </div>
                    </label>
                  );
                })
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#f1e4df] bg-[#fdfaf8] px-5 py-3.5">
              <span className="text-xs text-[#6b5a56]">
                <strong className="text-[#2e1520]">{pickerSelected.size}</strong> selected ·{" "}
                <span>{newAvailableCount} new</span> ·{" "}
                <span>{pickerItems.length - newAvailableCount} already in warehouse</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={importingPicker}
                  onClick={closeStorePicker}
                  className="rounded-full border border-[#dfc1b5] bg-white px-4 py-2 text-xs font-medium text-[#4a2535] transition hover:border-[#9a5d52] disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={pickerSelected.size === 0 || importingPicker}
                  onClick={() => void handleImportSelectedProducts()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#2e1520] px-5 py-2 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-40"
                >
                  {importingPicker && (
                    <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-white/35 border-t-white" aria-hidden="true" />
                  )}
                  {importingPicker ? `Importing (${pickerSelected.size})...` : `Import Selected (${pickerSelected.size})`}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Interactive Export Excel (.xlsx) Selection Modal */}
      {exportModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2e1520]/60 p-3 backdrop-blur-xs sm:p-4"
          onClick={closeExportModal}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-excel-modal-title"
            className="flex max-h-[90vh] w-[95vw] max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#dfc1b5] bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#f1e4df] px-5 py-4">
              <div>
                <h2 id="export-excel-modal-title" className="font-serif text-2xl italic text-[#9a5d52]">
                  Export Excel (.xlsx) — Select Batches
                </h2>
                <p className="mt-0.5 text-xs text-[#6b5a56]">
                  Active in-stock batches ({activeInStockCount}) are checked by default. Hidden / locked and zero-stock rows remain unchecked unless selected.
                </p>
              </div>
              <button
                type="button"
                disabled={exporting}
                onClick={closeExportModal}
                aria-label="Close Export Excel modal"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#dfc1b5] text-lg leading-none text-[#2e1520] transition hover:border-[#9a5d52] hover:bg-[#fdf0eb] disabled:opacity-40"
              >
                ×
              </button>
            </div>

            <div className="space-y-2.5 border-b border-[#f1e4df] bg-[#fdfaf8] px-5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={exportSearchRef}
                  value={exportQuery}
                  onChange={(event) => setExportQuery(event.target.value)}
                  placeholder="Search by title, brand, barcode, or status..."
                  aria-label="Search batches to export"
                  className={`${input} min-w-[220px] flex-1 py-2`}
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={selectActiveInStockOnly}
                    className="rounded-full border border-[#9a5d52] bg-white px-3 py-1.5 text-xs font-medium text-[#9a5d52] transition hover:bg-[#9a5d52] hover:text-white"
                  >
                    Active In-Stock Only
                  </button>
                  <button
                    type="button"
                    onClick={selectAllExportBatches}
                    className="rounded-full border border-[#dfc1b5] bg-white px-3 py-1.5 text-xs font-medium text-[#4a2535] transition hover:border-[#9a5d52] hover:bg-[#fdf0eb]"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={clearExportSelection}
                    className="rounded-full border border-[#dfc1b5] bg-white px-3 py-1.5 text-xs font-medium text-[#6b5a56] transition hover:border-[#9a5d52] hover:text-[#2e1520]"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#ead7cf] bg-white px-3.5 py-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#2e1520]">
                  <input
                    type="checkbox"
                    checked={includeCost}
                    disabled={isGuest}
                    onChange={(event) => setIncludeCost(event.target.checked)}
                    className="h-4 w-4 accent-[#9a5d52]"
                  />
                  Include Purchase/Cost Prices in Export
                </label>
                {includeCost && (
                  <span className="tabular-nums text-xs font-semibold text-[#9a5d52]">
                    Selected Valuation: {isGuest ? "—" : money(selectedExportValue)}
                  </span>
                )}
              </div>
            </div>

            <div className="min-h-0 flex-1 divide-y divide-[#f1e4df] overflow-y-auto px-5">
              {filteredExportBatches.length === 0 ? (
                <p className="py-12 text-center text-sm text-[#6b5a56]">
                  {batches.length === 0 ? "No warehouse batches available to export." : "No warehouse batches match your search."}
                </p>
              ) : (
                filteredExportBatches.map((batch) => {
                  const checked = exportSelected.has(batch.id);
                  const isHidden = Boolean(batch.hidden);
                  const totalUnits = warehouseUnits(batch);
                  const isOutOfStock = totalUnits === 0;
                  const imgSrc = cleanImageUrl(batch.image) || productById.get(batch.productId)?.image || "";
                  const batchBrand = brandOf(batch);
                  return (
                    <label
                      key={batch.id}
                      className={`flex cursor-pointer items-center gap-3 py-2.5 transition hover:bg-[#fdfaf8] ${
                        checked ? "bg-[#fdf0eb]/50" : isHidden ? "bg-stone-50/70 opacity-75" : ""
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={exporting}
                        onChange={() => toggleExportBatch(batch.id)}
                        className="h-4 w-4 shrink-0 accent-[#9a5d52]"
                      />
                      {imgSrc ? (
                        renderThumb(`row-${imgSrc}`, imgSrc, batch.title, "h-10 w-10 min-w-[40px] shrink-0 rounded-lg border border-[#ead7cf] bg-white p-0.5")
                      ) : (
                        <span className="flex h-10 w-10 min-w-[40px] shrink-0 items-center justify-center rounded-lg border border-[#ead7cf] bg-white text-[9px] font-medium text-[#9a5d52]">
                          IMG
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-[#2e1520]">{batch.title || "Untitled product"}</span>
                          {isHidden && (
                            <span className="shrink-0 rounded-full border border-stone-300 bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-stone-600">
                              Hidden / Locked
                            </span>
                          )}
                          {isOutOfStock && (
                            <span className="shrink-0 rounded-full border border-[#e6a39a] bg-[#fdecea] px-2 py-0.5 text-[10px] font-semibold text-[#922b21]">
                              Out of Stock (0)
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-[#6b5a56]">
                          {batchBrand ? `${batchBrand} · ` : ""}
                          <span className="font-mono">Barcode: {batch.barcode || "—"}</span>
                          {batch.expiry ? ` · Exp: ${batch.expiry} (${formatExpiryRemaining(batch.expiry)})` : ""}
                        </p>
                      </div>
                      <div className="shrink-0 text-end">
                        <span className={`block tabular-nums text-xs font-bold ${isOutOfStock ? "text-[#922b21]" : "text-[#2e1520]"}`}>
                          {totalUnits.toLocaleString("en-US")} {totalUnits === 1 ? "unit" : "units"}
                        </span>
                        {includeCost && (
                          <span className="mt-0.5 block tabular-nums text-[11px] text-[#6b5a56]">
                            {isGuest ? "—" : money(stockValue(batch))}
                          </span>
                        )}
                      </div>
                    </label>
                  );
                })
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#f1e4df] bg-[#fdfaf8] px-5 py-3.5">
              <span className="text-xs text-[#6b5a56]">
                <strong className="text-[#2e1520]">{selectedExportBatches.length}</strong> of {batches.length} batches selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={exporting}
                  onClick={closeExportModal}
                  className="rounded-full border border-[#dfc1b5] bg-white px-4 py-2 text-xs font-medium text-[#4a2535] transition hover:border-[#9a5d52] disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={selectedExportBatches.length === 0 || exporting}
                  onClick={() => void handleDownloadSelectedExcel()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#2e1520] px-5 py-2 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-40"
                >
                  {exporting && (
                    <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-white/35 border-t-white" aria-hidden="true" />
                  )}
                  {exporting ? `Generating Excel (${selectedExportBatches.length})...` : `Download Excel (${selectedExportBatches.length} Selected)`}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Duplicate Barcode Confirmation Modal (3 Explicit Actions) */}
      {duplicateConfirm && (() => {
        const existing = duplicateConfirm.existingBatch;
        const incoming = duplicateConfirm.incoming;
        const existingImg =
          cleanImageUrl(existing.image) ||
          productById.get(existing.productId)?.image ||
          cleanImageUrl(incoming.image);
        const currentUnits = warehouseUnits(existing);
        const effectiveUbox = incoming.hasExplicitUnitsPerBox
          ? incoming.unitsPerBox
          : Math.max(1, existing.unitsPerBox || 1);
        const incomingUnits = incoming.boxes * effectiveUbox + incoming.looseUnits;
        return (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-xs sm:p-4"
            onClick={handleCancelDuplicateConfirm}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="duplicate-barcode-modal-title"
              className="max-h-[90vh] w-[95vw] max-w-md overflow-y-auto rounded-2xl border border-[#dfc1b5] bg-white p-5 shadow-2xl sm:p-6"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#f1e4df] pb-3.5">
                <div>
                  <span className="inline-block rounded-full border border-[#e8c987] bg-[#fbf3dd] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#5b4310]">
                    Duplicate Barcode Guardrail
                  </span>
                  <h2 id="duplicate-barcode-modal-title" className="mt-1.5 font-serif text-2xl italic text-[#2e1520]">
                    Barcode Already Exists in Warehouse
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={duplicateBusy}
                  onClick={handleCancelDuplicateConfirm}
                  aria-label="Close confirmation dialog"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#dfc1b5] text-lg leading-none text-[#2e1520] hover:border-[#9a5d52] disabled:opacity-40"
                >
                  ×
                </button>
              </div>

              {/* Existing Batch Preview */}
              <div className="mt-4 rounded-xl border border-[#ead7cf] bg-[#fdfaf8] p-3.5">
                <div className="flex items-center gap-3">
                  {existingImg ? (
                    renderThumb(`dup-${existingImg}`, existingImg, existing.title, "h-14 w-14 min-w-[56px] shrink-0 rounded-lg border border-[#dfc1b5] bg-white p-1")
                  ) : (
                    <span className="flex h-14 w-14 min-w-[56px] shrink-0 items-center justify-center rounded-lg border border-[#dfc1b5] bg-white text-[10px] font-semibold text-[#9a5d52]">
                      IMG
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-xs font-semibold text-[#2e1520]">
                      {existing.title || "Untitled product"}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] font-semibold text-[#6b5a56]">
                      Barcode: {existing.barcode || incoming.barcode}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-[#2e1520] px-2.5 py-0.5 tabular-nums text-[10px] font-semibold text-white">
                        Current Stock: {currentUnits.toLocaleString("en-US")} {currentUnits === 1 ? "unit" : "units"}
                      </span>
                      <span className="rounded-full border border-[#dfc1b5] bg-white px-2.5 py-0.5 text-[10px] font-medium text-[#6b5a56]">
                        Expiry: {existing.expiry ? `${existing.expiry} (${formatExpiryRemaining(existing.expiry)})` : "No expiry"}
                      </span>
                    </div>
                  </div>
                </div>

                {(incomingUnits > 0 || incoming.expiry) && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#ead7cf] pt-2 text-[11px] text-[#4a2535]">
                    <span>
                      Entered quantity: <strong>+{incomingUnits.toLocaleString("en-US")} {incomingUnits === 1 ? "unit" : "units"}</strong>
                      {incoming.boxes > 0 ? ` (${incoming.boxes} box × ${effectiveUbox}${incoming.looseUnits > 0 ? ` + ${incoming.looseUnits}` : ""})` : ""}
                    </span>
                    {incoming.expiry && (
                      <span className="font-medium text-[#9a5d52]">New Exp: {incoming.expiry}</span>
                    )}
                  </div>
                )}
              </div>

              <p className="mt-3 text-xs leading-relaxed text-[#6b5a56]">
                Choose whether to merge into the existing batch row or log a separate batch/lot (e.g. for a new expiry date or shipment):
              </p>

              {/* 3 Explicit Action Buttons */}
              <div className="mt-4 flex flex-col gap-2">
                <button
                  type="button"
                  disabled={duplicateBusy}
                  onClick={handleConfirmUpdateExisting}
                  className="w-full rounded-xl bg-[#2e1520] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:opacity-90 disabled:opacity-50"
                >
                  Update Existing Original
                  {incomingUnits > 0 ? ` (+${incomingUnits} → ${(currentUnits + incomingUnits).toLocaleString("en-US")} units)` : ""}
                </button>
                <button
                  type="button"
                  disabled={duplicateBusy}
                  onClick={handleConfirmDuplicateNewLot}
                  className="w-full rounded-xl border border-[#9a5d52] bg-[#fdf0eb] px-4 py-2.5 text-xs font-semibold text-[#2e1520] transition hover:bg-[#9a5d52] hover:text-white disabled:opacity-50"
                >
                  Duplicate as New Batch / Lot
                </button>
                <button
                  type="button"
                  disabled={duplicateBusy}
                  onClick={handleCancelDuplicateConfirm}
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-600 transition hover:border-slate-300 hover:text-slate-900 disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </section>
          </div>
        );
      })()}
    </div>
  );
}
