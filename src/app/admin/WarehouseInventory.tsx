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
const btn = "rounded-full border border-[#9a5d52] px-3 py-1.5 text-xs font-medium text-[#9a5d52] transition hover:bg-[#9a5d52] hover:text-white disabled:opacity-50";
const TABLE_HEADERS = ["IMG", "PRODUCT TITLE", "BARCODE", "BOXES", "U/BOX", "LOOSE", "TOTAL", "EXPIRY", "COST AED", "STOCK VALUE", "ACTIONS"] as const;
const QTY_FIELDS = ["boxes", "unitsPerBox", "looseUnits"] as const;
const SAVE_DEBOUNCE_MS = 600;

const stripGlvPrefix = (value: string) => value.replace(/^\s*GLV-/i, "");
const cleanBarcode = (value: string) => stripGlvPrefix(value.trim()).trim();
const stockValue = (batch: WarehouseBatch) => warehouseUnits(batch) * (batch.costPrice ?? 0);
const money = (fils: number) => `AED ${(fils / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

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

async function generateWarehouseXlsx(batches: WarehouseBatch[], products: ProductRow[], includeCost: boolean): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const productImageById = new Map<number, string>(products.map((product) => [product.id, product.image]));
  const resolvedImages = batches.map((batch) => batch.image || productImageById.get(batch.productId) || "");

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
  const [exporting, setExporting] = useState(false);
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

  async function exportExcel() {
    if (exporting) return;
    setExporting(true);
    try {
      const xlsxBytes = await generateWarehouseXlsx(batches, list, includeCost);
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
    } finally {
      setExporting(false);
    }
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
          <button type="button" disabled={exporting} onClick={() => void exportExcel()} className={btn}>
            {exporting ? "Generating Excel…" : "Export Excel (.xlsx)"}
          </button>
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
                      <span className="mt-1 block text-[9px] font-medium">{formatExpiryRemaining(batch.expiry)}</span>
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
