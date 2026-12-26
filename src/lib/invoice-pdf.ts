import type { SiteSettings } from "@/lib/settings";

export type InvoiceLine = { name: string; brand?: string; size?: string; price: number; qty: number };
export type InvoiceOrder = {
  id: number; name: string; email: string; address: string; phone?: string | null;
  total: number; createdAt: string | Date; payment: string; promo?: string; items: InvoiceLine[];
  waybill?: string;
};
type Settings = Partial<SiteSettings> & { trn?: string; vatTrn?: string };

const clean = (value: unknown) => String(value ?? "").replace(/[^\x20-\x7E]/g, "?");
const escape = (value: unknown) => clean(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
const money = (fils: number) => `AED ${(fils / 100).toFixed(2)}`;
function wrap(value: string, max: number) {
  const words = clean(value).split(/\s+/); const lines: string[] = []; let line = "";
  for (const word of words) {
    if (`${line} ${word}`.trim().length > max && line) { lines.push(line); line = word; }
    else line = `${line} ${word}`.trim();
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}
function addressOnly(value: string) { return value.replace(/\s*·?\s*Phone:\s*[^·\n]+/gi, "").trim(); }

/** A dependency-free A4 PDF writer with byte-accurate xref offsets and automatic continuation pages. */
export function generateOrderInvoicePdfBase64(order: InvoiceOrder, settings: Settings = {}): string {
  const merchandise = order.items.reduce((sum, line) => sum + line.price * line.qty, 0);
  const shippingMatch = /Shipping:\s*AED\s*([\d.]+)/i.exec(order.address);
  const discountMatch = /Discount:\s*AED\s*([\d.]+)/i.exec(order.address);
  let shipping = shippingMatch ? Math.round(Number(shippingMatch[1]) * 100) : 0;
  let discount = discountMatch ? Math.round(Number(discountMatch[1]) * 100) : 0;
  if (!shippingMatch && !discountMatch) {
    const adjustment = order.total - merchandise;
    if (adjustment >= 0) shipping = adjustment; else discount = -adjustment;
  } else if (!shippingMatch) shipping = Math.max(0, order.total - merchandise + discount);
  else if (!discountMatch) discount = Math.max(0, merchandise + shipping - order.total);
  const subtotal = merchandise / 1.05;
  const delivery = shipping / 1.05;
  const promo = discount / 1.05;
  const vat = order.total - (subtotal + delivery - promo);
  const trn = settings.trn || settings.vatTrn || "";
  const pages: string[] = [];
  let ops: string[] = [];
  let y = 800;
  const text = (x: number, baseline: number, size: number, value: unknown, bold = false) => {
    ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf 0.18 0.08 0.12 rg 1 0 0 1 ${x} ${baseline} Tm (${escape(value)}) Tj ET`);
  };
  const right = (x: number, baseline: number, size: number, value: unknown, bold = false) => {
    const rendered = clean(value); text(x - rendered.length * size * 0.52, baseline, size, rendered, bold);
  };
  const rule = (baseline = y) => { ops.push(`0.65 0.35 0.31 RG 0.7 w 40 ${baseline} m 555 ${baseline} l S`); };
  const beginPage = (continued = false) => {
    ops = []; y = 800;
    text(40, y, 22, "GLOVA COSMETICS", true); y -= 18;
    text(40, y, 9, "Glova Swiss General Trading L.L.C - Business Bay, Dubai, UAE"); y -= 13;
    if (trn) { text(40, y, 9, `TRN: ${trn}`); y -= 13; }
    const waybillCode =
      order.waybill ||
      `G-${new Date(order.createdAt || Date.now()).getUTCFullYear() || 2026}-${String(100 + Math.max(1, order.id)).padStart(5, "0")}`;
    right(555, 800, 15, `TAX INVOICE #INV-${order.id}`, true);
    right(555, 784, 9, `Waybill: ${waybillCode}`, true);
    right(555, 771, 9, continued ? "Continued" : `Order Date: ${clean(order.createdAt).slice(0, 10)}`);
    right(555, 758, 9, `Payment Method: ${order.payment === "card" ? "Online Card" : "COD"}`);
    y = Math.min(y - 10, 748); rule(y); y -= 22;
  };
  const endPage = () => {
    ops.push(`0.65 0.35 0.31 RG 0.5 w 40 54 m 555 54 l S`);
    text(40, 38, 8, "Thank you for choosing Glova Cosmetics. This is a computer-generated UAE VAT tax invoice.");
    pages.push(ops.join("\n"));
  };
  const newPage = (continued = true) => { endPage(); beginPage(continued); };

  beginPage(false);
  text(40, y, 10, "BILL TO", true); text(300, y, 10, "SHIP TO", true); y -= 15;
  text(40, y, 10, order.name, true); y -= 13;
  text(40, y, 9, order.phone || "-"); y -= 12;
  text(40, y, 9, order.email);
  const addressLines = wrap(addressOnly(order.address), 48);
  let addressY = y - 26;
  for (const line of addressLines) { text(300, addressY, 9, line); addressY -= 12; }
  y = Math.min(y - 14, addressY - 8); rule(y); y -= 20;

  const headings = [40, 245, 300, 350, 430, 520];
  text(headings[0], y, 8, "PRODUCT DESCRIPTION & SIZE", true);
  text(headings[1], y, 8, "QTY", true); text(headings[2], y, 8, "UNIT EXCL.", true);
  text(headings[3], y, 8, "VAT 5%", true); right(555, y, 8, "LINE TOTAL AED", true);
  y -= 8; rule(y); y -= 16;

  order.items.forEach((line, index) => {
    const description = `${line.brand ? `${line.brand} ` : ""}${line.name}`;
    const lines = wrap(description, 43);
    const required = Math.max(28, lines.length * 11 + 16);
    if (y - required < 100) newPage(true);
    const top = y;
    lines.forEach((part, i) => text(40, top - i * 11, 9, part));
    text(40, top - lines.length * 11, 8, line.size || `SKU-${index + 1}`);
    const gross = line.price * line.qty;
    const lineNet = gross / 1.05;
    text(250, top, 9, line.qty);
    right(345, top, 9, money(line.price / 1.05));
    right(425, top, 9, money(gross - lineNet));
    right(555, top, 9, money(gross));
    y = top - required; rule(y); y -= 10;
  });

  if (y < 155) newPage(true);
  const totals: [string, number, boolean?][] = [
    ["Subtotal (Excl. VAT)", subtotal], ["Delivery Fee", delivery],
    ...(discount > 0 ? [["Promo Discount", -promo] as [string, number, boolean?]] : []),
    ["UAE VAT (5%)", vat], ["GRAND TOTAL (AED)", order.total, true],
  ];
  totals.forEach(([label, amount, bold]) => {
    text(330, y, bold ? 12 : 10, label, !!bold);
    right(555, y, bold ? 12 : 10, money(amount), !!bold);
    y -= bold ? 20 : 16;
  });
  y += 4; rule(y); y -= 18;
  text(40, y, 8, "Prices are shown in AED and include VAT where indicated.");
  endPage();

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = []; let length = 0;
  const add = (value: string | Uint8Array) => { const bytes = typeof value === "string" ? encoder.encode(value) : value; chunks.push(bytes); length += bytes.length; };
  add("%PDF-1.4\n");
  const objects: string[] = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  const kids = pages.map((_, index) => `${5 + index * 2} 0 R`).join(" ");
  objects[2] = `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>";
  pages.forEach((stream, index) => {
    const pageNumber = 5 + index * 2; const contentNumber = pageNumber + 1;
    objects[pageNumber] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentNumber} 0 R >>`;
    objects[contentNumber] = `<< /Length ${encoder.encode(stream).length} >>\nstream\n${stream}\nendstream`;
  });
  const offsets: number[] = [0];
  for (let index = 1; index < objects.length; index++) {
    offsets[index] = length;
    add(`${index} 0 obj\n${objects[index]}\nendobj\n`);
  }
  const xref = length;
  add(`xref\n0 ${objects.length}\n0000000000 65535 f \n`);
  for (let index = 1; index < objects.length; index++) add(`${String(offsets[index]).padStart(10, "0")} 00000 n \n`);
  add(`trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return Buffer.from(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)))).toString("base64");
}
