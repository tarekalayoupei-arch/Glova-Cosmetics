"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { MouseEvent } from "react";
import type { Note, OrderLine, OrderStatus } from "@/lib/operations";
import { addOrderNote, advanceOrderAndNotify, getCustomerNotificationMeta, resendCustomerNotification, setShipment } from "./actions";
import ExportCsv from "./ExportCsv";
import { whatsappNumber } from "@/lib/phone";

export type OrderItem = OrderLine & { image?: string };
export type OrderView = { id: number; name: string; email: string; address: string; phone: string; total: number; createdAt: string; payment: "card" | "cod"; status: OrderStatus; promo: string; notes: Note[]; items: OrderItem[]; courier?: string; awb?: string };
const STATUS_AR: Record<OrderStatus, string> = { new: "قيد المراجعة", confirmed: "مؤكّد", packing: "يتم التجهيز", out: "في الطريق إليك", delivered: "تم التسليم", cancelled: "ملغى" };
const input = "rounded-lg border border-[#dfc1b5] bg-white px-2 py-1 text-xs outline-none focus:border-[#9a5d52]";
const panel = "rounded-2xl border border-[#dfc1b5]/60 bg-white shadow-xs";

async function copyText(text: string) {
  try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; } } catch { /* fallback */ }
  try {
    const field = document.createElement("textarea");
    field.value = text;
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(field);
    return ok;
  } catch {
    return false;
  }
}

function useCopiedEmail() {
  const [copied, setCopied] = useState<number | null>(null);
  useEffect(() => {
    if (copied === null) return;
    const timer = window.setTimeout(() => setCopied(null), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  return {
    copied,
    copy: (id: number, email: string) => (event: MouseEvent<HTMLAnchorElement>) => {
      event.stopPropagation();
      setCopied(id);
      void copyText(email);
    },
  };
}

/** ISO/IEC 16388 Code 39: nine bar/space widths per character, with start/stop delimiters. */
const CODE39: Record<string, string> = {
  "0": "000110100", "1": "100100001", "2": "001100001", "3": "101100000", "4": "000110001", "5": "100110000", "6": "001110000", "7": "000100101", "8": "100100100", "9": "001100100",
  A: "100001001", B: "001001001", C: "101001000", D: "000011001", E: "100011000", F: "001011000", G: "000001101", H: "100001100", I: "001001100", J: "000011100",
  K: "100000011", L: "001000011", M: "101000010", N: "000010011", O: "100010010", P: "001010010", Q: "000000111", R: "100000110", S: "001000110", T: "000010110",
  U: "110000001", V: "011000001", W: "111000000", X: "010010001", Y: "110010000", Z: "011010000", "-": "010000101", ".": "110000100", " ": "011000100", $: "010101000", "/": "010100010", "+": "010001010", "%": "000101010", "*": "010010100",
};
function barcodeSvg(value: string) {
  const text = value.toUpperCase().replace(/[^0-9A-Z .$\-\/+%]/g, "-").slice(0, 32) || "ORDER";
  const encoded = `*${text}*`; let x = 10; const bars: string[] = [];
  for (const char of encoded) {
    const pattern = CODE39[char] || CODE39["-"];
    for (let index = 0; index < 9; index++) { const width = pattern[index] === "1" ? 3 : 1; if (index % 2 === 0) bars.push(`<rect x="${x}" y="0" width="${width}" height="60" fill="#111"/>`); x += width; }
    x += 1;
  }
  const totalWidth = x + 10;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} 64" preserveAspectRatio="xMidYMid meet" style="width:100%;max-width:100%;height:64px;display:block" role="img" aria-label="Barcode ${text}">${bars.join("")}</svg>`;
}
function printWindow(title: string, styles: string, body: string) {
  const win = window.open("", "_blank", "width=900,height=900");
  if (!win) return;
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>${styles}</style></head><body>${body}</body></html>`);
  win.document.close();
  win.focus();
  win.print();
}
function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] || char);
}

const COURIER_PARTNERS = ["In-House Dubai Driver", "Quiqup", "Aramex", "Jeebly", "Fetchr / SMSA", "Other"] as const;

export default function OrdersModule({ orders, currency, statuses, costs = {}, canViewProfit = false, canDelete = false, trn = "", strictPrintLock = true }: { orders: OrderView[]; currency: string; statuses: { id: OrderStatus; label: string }[]; costs?: Record<number, number>; canViewProfit?: boolean; canDelete?: boolean; trn?: string; strictPrintLock?: boolean }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [payment, setPayment] = useState("all");
  const [invoice, setInvoice] = useState<OrderView | null>(null);
  const [notesFor, setNotesFor] = useState<number | null>(null);
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [statusBusy, setStatusBusy] = useState<number | null>(null);
  const [notifyBusy, setNotifyBusy] = useState<number | null>(null);
  const [notices, setNotices] = useState<Record<number, { status: string; at: string; error: string }>>({});
  const [preview, setPreview] = useState<{ src: string; x: number; y: number } | null>(null);
  const [zoomImage, setZoomImage] = useState("");
  const [packed, setPacked] = useState<Record<string, Record<number, number>>>({});
  const [packedReady, setPackedReady] = useState(false);
  const { copied, copy: copyEmail } = useCopiedEmail();

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const initialQuery = new URLSearchParams(window.location.search).get("q") ?? "";
      if (initialQuery) setQuery(initialQuery);
      try {
        setPacked(JSON.parse(localStorage.getItem("glova_pick_pack") || "{}"));
      } catch {
        setPacked({});
      }
      setPackedReady(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (packedReady) {
      try { localStorage.setItem("glova_pick_pack", JSON.stringify(packed)); } catch { /* private storage may be unavailable */ }
    }
  }, [packed, packedReady]);

  useEffect(() => {
    let active = true;
    Promise.all(orders.map(async (order) => [order.id, await getCustomerNotificationMeta(order.id)] as const)).then((entries) => {
      if (active) setNotices(Object.fromEntries(entries));
    }).catch(() => { /* Existing controls remain available if metadata cannot load. */ });
    return () => { active = false; };
  }, [orders]);

  const money = (fils: number) => `${currency}${(fils / 100).toFixed(2)}`;
  const date = (iso: string) => iso.slice(0, 10);
  const statusLabel = (id: OrderStatus) => statuses.find((item) => item.id === id)?.label ?? id;
  const packedQty = (orderId: number, lineId: number) => packed[String(orderId)]?.[lineId] ?? 0;
  const verified = (order: OrderView) => order.items.length > 0 && order.items.every((line) => packedQty(order.id, line.id) === line.qty);
  const canPrint = (order: OrderView) => !strictPrintLock || verified(order);
  const shown = useMemo(() => {
    const wanted = query.toLowerCase();
    return orders.filter((order) => (status === "all" || order.status === status) && (payment === "all" || order.payment === payment) && (!wanted || `#${order.id} ${order.name} ${order.email} ${order.phone} ${order.address}`.toLowerCase().includes(wanted)));
  }, [orders, query, status, payment]);
  const setPackedQty = (orderId: number, lineId: number, value: number) => setPacked((current) => ({ ...current, [orderId]: { ...current[orderId], [lineId]: Math.max(0, Math.min(99, Number.isFinite(value) ? value : 0)) } }));
  const addressOnly = (address: string) => address.replace(/\s*·?\s*Phone:\s*[^·\n]+/gi, "").trim();
  const autoStatus = (order: OrderView) => order.status === "cancelled" ? { label: "Cancelled", tone: "bg-[#ececec] text-[#8a2f25]" } : order.status === "delivered" ? { label: "Delivered", tone: "bg-[#dcefe2] text-[#1d5634]" } : order.status === "out" ? { label: "Shipped", tone: "bg-[#dce8ef] text-[#1f4356]" } : order.status === "packing" ? { label: "Packed", tone: "bg-[#f4e2db] text-[#9a5d52]" } : { label: "Pending", tone: "bg-[#f3e7c9] text-[#5b4310]" };

  function showPreview(src: string, element: HTMLElement) {
    const rect = element.getBoundingClientRect();
    setPreview({ src, x: Math.min(window.innerWidth - 192, rect.right + 10), y: Math.max(8, Math.min(window.innerHeight - 192, rect.top - 8)) });
  }

  function advanceOrder(order: OrderView) {
    if (strictPrintLock && !verified(order)) return;
    setStatusBusy(order.id);
    startTransition(async () => {
      const result = await advanceOrderAndNotify(order.id, order.courier && order.awb ? "out" : "packing");
      setNotices((current) => ({ ...current, [order.id]: result }));
      setInvoice(order);
      router.refresh();
      setStatusBusy(null);
    });
  }

  function resendNotice(orderId: number) {
    setNotifyBusy(orderId);
    startTransition(async () => {
      const result = await resendCustomerNotification(orderId);
      setNotices((current) => ({ ...current, [orderId]: { status: result.status, at: result.sentAt || current[orderId]?.at || "", error: result.error || "" } }));
      router.refresh();
      setNotifyBusy(null);
    });
  }

  function whatsappHref(order: OrderView) {
    const digits = whatsappNumber(order.phone || order.address); if (!digits) return "";
    const dispatch = order.courier || order.awb ? ` Your Glova Cosmetics order #${order.id} is on the way via ${order.courier || "our delivery partner"}, Tracking: ${order.awb || "to be assigned"}.` : "";
    const text = `Hello ${order.name}, your Glova order #${order.id} is now: ${statusLabel(order.status)}. Total: ${money(order.total)}.${dispatch}\nمرحباً ${order.name}، حالة طلبك #${order.id}: ${STATUS_AR[order.status]}.`;
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  }

  function printBoxLabel(order: OrderView) {
    if (strictPrintLock && !verified(order)) return;
    const code = order.awb || `GLV-${order.id}`;
    const pieces = order.items.reduce((sum, line) => sum + line.qty, 0);
    const address = escapeHtml(addressOnly(order.address));
    const body = `<main class="label"><header><b>Glova Cosmetics</b><span>Dubai, UAE</span></header><div class="rule"></div><section class="meta"><strong>ORDER #${order.id}</strong><span>${date(order.createdAt)}</span></section><section class="recipient"><small>RECIPIENT</small><h2>${escapeHtml(order.name)}</h2><p>${escapeHtml(order.phone || "—")}</p><p>${address}</p></section><section class="shipping"><p><b>Courier:</b> ${escapeHtml(order.courier || "Glova delivery partner")}</p><p><b>Total pieces:</b> ${pieces}</p><p><b>Payment:</b> ${order.payment === "card" ? "PAID" : "COD"}</p></section><section class="barcode">${barcodeSvg(code)}<p>${escapeHtml(code)}</p></section></main>`;
    const styles = `@page{size:100mm 150mm;margin:3mm}*{box-sizing:border-box}body{margin:0;width:94mm;height:144mm;overflow:hidden;page-break-inside:avoid;font-family:Arial,sans-serif;color:#111;font-size:9pt}.label{width:94mm;height:144mm;overflow:hidden;page-break-inside:avoid;display:flex;flex-direction:column}header{display:flex;justify-content:space-between;align-items:end;font-size:12pt}header span{font-size:8pt}.rule{border-bottom:2px solid #111;margin:2mm 0}.meta{display:flex;justify-content:space-between;font-size:10pt}.recipient{margin-top:3mm}.recipient small{font-size:7pt}.recipient h2{margin:1mm 0;font-size:14pt}.recipient p{margin:1mm 0;line-height:1.3}.shipping{margin-top:3mm;padding-top:2mm;border-top:1px solid #777}.shipping p{margin:1mm 0}.barcode{margin-top:auto;padding-top:2mm;width:100%;max-width:100%;overflow:hidden;text-align:center;page-break-inside:avoid}.barcode svg{width:100%!important;max-width:100%!important;height:15mm!important}.barcode p{margin:1mm 0 0;font-weight:bold;font-size:9pt;letter-spacing:.4px;overflow-wrap:anywhere}`;
    printWindow(`Box label #${order.id}`, styles, body);
  }

  function printInvoice(order: OrderView) {
    if (!verified(order)) return;
    const merchandise = order.items.reduce((sum, line) => sum + line.price * line.qty, 0);
    const shippingMatch = /Shipping:\s*AED\s*([\d.]+)/i.exec(order.address);
    const discountMatch = /Discount:\s*AED\s*([\d.]+)/i.exec(order.address);
    let shipping = shippingMatch ? Math.round(Number(shippingMatch[1]) * 100) : 0;
    let discount = discountMatch ? Math.round(Number(discountMatch[1]) * 100) : 0;
    if (!shippingMatch && !discountMatch) {
      const adjustment = order.total - merchandise;
      if (adjustment >= 0) shipping = adjustment;
      else discount = -adjustment;
    } else if (!shippingMatch) shipping = Math.max(0, order.total - merchandise + discount);
    else if (!discountMatch) discount = Math.max(0, merchandise + shipping - order.total);
    const subtotalEx = merchandise / 1.05;
    const shippingEx = shipping / 1.05;
    const discountEx = discount / 1.05;
    const vat = order.total - (subtotalEx + shippingEx - discountEx);
    const address = escapeHtml(addressOnly(order.address));
    const rows = order.items.map((line, index) => {
      const gross = line.price * line.qty;
      const lineEx = gross / 1.05;
      return `<tr><td>${index + 1}</td><td>${escapeHtml(`${line.brand} ${line.name}`)}<small>${escapeHtml(line.size || `SKU-${line.id}`)}</small></td><td>${line.qty}</td><td>${money(line.price / 1.05)}</td><td>${money(gross - lineEx)}</td><td>${money(gross)}</td></tr>`;
    }).join("");
    const body = `<header class="head"><div><h1>Glova Cosmetics</h1><p>Glova Swiss General Trading L.L.C<br>Business Bay, Dubai, UAE${trn ? `<br>TRN: ${escapeHtml(trn)}` : ""}</p></div><div class="invoice-title"><h2>UAE TAX INVOICE</h2><p><b>Invoice #INV-${order.id}</b><br>Order #${order.id}<br>Invoice Date: ${date(order.createdAt)}<br>Payment Method: ${order.payment === "card" ? "Online Card" : "COD"}</p></div></header><section class="parties"><div><h3>BILL TO</h3><p><b>${escapeHtml(order.name)}</b><br>${escapeHtml(order.phone || "—")}<br>${escapeHtml(order.email)}</p></div><div><h3>SHIP TO</h3><p>${address}</p></div></section><table><thead><tr><th>#</th><th>Product Description & Size</th><th>Qty</th><th>Unit Price<br>(Excl. VAT)</th><th>VAT (5%)</th><th>Line Total<br>(Incl. VAT AED)</th></tr></thead><tbody>${rows}</tbody></table><section class="summary"><table><tr><td>Subtotal (Excl. VAT)</td><td>${money(subtotalEx)}</td></tr><tr><td>Shipping / Delivery Fee</td><td>${money(shippingEx)}</td></tr>${discount > 0 ? `<tr><td>Promo Discount ${escapeHtml(order.promo)}</td><td>−${money(discountEx)}</td></tr>` : ""}<tr><td>UAE VAT (5%)</td><td>${money(vat)}</td></tr><tr class="grand"><td>Grand Total (AED)</td><td>${money(order.total)}</td></tr></table></section><footer>Thank you for choosing Glova Cosmetics.<br>This is a computer-generated UAE VAT tax invoice. Prices above are shown in AED and include VAT where indicated.</footer>`;
    const styles = `@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#2e1520;font-size:10pt}h1{font-family:Georgia,serif;font-style:italic;color:#9a5d52;margin:0;font-size:30px}p{margin:4px 0;line-height:1.5}.head{display:flex;justify-content:space-between;border-bottom:2px solid #9a5d52;padding-bottom:18px}.invoice-title{text-align:right}.invoice-title h2{font-size:19px;letter-spacing:1px}.parties{display:grid;grid-template-columns:1fr 1fr;gap:25px;margin:22px 0}.parties>div{padding:12px;background:#fdf0eb;border:1px solid #dfc1b5;border-radius:8px}.parties h3{margin:0 0 8px;color:#9a5d52;font-size:10px;letter-spacing:1px}table{width:100%;border-collapse:collapse}th,td{padding:8px;border-bottom:1px solid #dfc1b5;text-align:left;vertical-align:top}th{background:#f7f1ee;color:#9a5d52;font-size:9px;text-transform:uppercase}td small{display:block;color:#6b5a56;margin-top:3px}tr{page-break-inside:avoid}.summary{display:flex;justify-content:flex-end;margin-top:22px}.summary table{width:78mm}.summary td{padding:7px}.summary td:last-child{text-align:right}.grand td{font-size:14px;font-weight:bold;border-top:2px solid #2e1520;border-bottom:2px solid #2e1520}footer{margin-top:35px;padding-top:12px;border-top:1px solid #dfc1b5;text-align:center;color:#6b5a56;font-size:9px;line-height:1.6}`;
    printWindow(`UAE Tax Invoice INV-${order.id}`, styles, body);
  }

  const csv = [["Order", "Date", "Customer", "Email", "Phone", "Payment", "Status", "Courier", "AWB", "Total AED"], ...shown.map((order) => [order.id, date(order.createdAt), order.name, order.email, order.phone, order.payment, order.status, order.courier || "", order.awb || "", (order.total / 100).toFixed(2)])];

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl italic text-[#9a5d52] sm:text-4xl">SAP WMS · Pick &amp; Pack Orders</h1>
          <p className="mt-1 text-xs text-[#6b5a56] sm:text-sm">Enter the exact packed quantity for every item to unlock invoice and barcode printing.</p>
        </div>
        <ExportCsv filename="glova-orders.csv" rows={csv} label="Export CSV" />
      </div>

      {/* Stacked 2-column filter grid on mobile · Horizontal bar on md+ */}
      <div className={`${panel} grid grid-cols-2 gap-2 p-3 md:flex md:flex-wrap`}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search order #, customer, phone…"
          className={`${input} col-span-2 py-2 md:min-w-52 md:flex-1 md:py-1`}
        />
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${input} py-2 md:py-1`}>
          <option value="all">All statuses</option>
          {statuses.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
        <select value={payment} onChange={(e) => setPayment(e.target.value)} className={`${input} py-2 md:py-1`}>
          <option value="all">All payment methods</option>
          <option value="card">Card / Apple Pay</option>
          <option value="cod">Cash on Delivery</option>
        </select>
      </div>

      {/* Mobile Touch-Friendly Order Cards (< md) */}
      <div className="space-y-3 md:hidden">
        {shown.length === 0 && (
          <div className={`${panel} p-8 text-center text-sm text-[#6b5a56]`}>No orders match.</div>
        )}
        {shown.map((order) => {
          const badge = autoStatus(order);
          const isVerified = verified(order);
          const unlocked = canPrint(order);
          const wa = whatsappHref(order);
          const netProfit = order.items.reduce((sum, item) => sum + (item.price - (costs[item.id] ?? 0)) * item.qty, 0);
          return (
            <article key={order.id} className="space-y-3 rounded-xl border border-[#dfc1b5]/70 bg-white p-3.5 shadow-xs">
              {/* Top Header */}
              <div className="flex items-start justify-between gap-2 border-b border-[#f1e4df] pb-2.5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#2e1520]">Order #{order.id}</span>
                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.tone}`}>
                      {badge.label}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#6b5a56]">{date(order.createdAt)} · {order.payment === "card" ? "Card / Paid" : "COD"}</p>
                </div>
                <div className="text-end">
                  <strong className="block tabular-nums text-sm font-bold text-[#2e1520]">{money(order.total)}</strong>
                  {order.promo && <span className="block text-[11px] font-medium text-[#9a5d52]">{order.promo}</span>}
                  {canViewProfit && <span className="block tabular-nums text-[11px] font-medium text-[#1d5634]">Net {money(netProfit)}</span>}
                </div>
              </div>

              {/* Customer Info */}
              <div className="rounded-xl bg-[#fdfaf8] p-2.5 text-xs leading-5">
                <p className="font-semibold text-[#2e1520]">{order.name}</p>
                <p className="text-[#6b5a56]">{order.phone || "—"} {order.email ? `· ${order.email}` : ""}</p>
                <p className="mt-0.5 break-words text-[#6b5a56]">{addressOnly(order.address)}</p>
              </div>

              {/* Line Items with 56x56 Thumbnails & Thumb-Friendly Packed Inputs */}
              <div className="space-y-2">
                {order.items.map((line, itemIdx) => {
                  const currentPacked = packedQty(order.id, line.id);
                  const lineMatched = currentPacked === line.qty;
                  return (
                    <div
                      key={`${order.id}-${line.id}-${itemIdx}`}
                      className={`flex items-center gap-3 rounded-xl border p-2.5 ${
                        lineMatched ? "border-[#a9d5b7] bg-[#eef8f0]/70" : "border-[#ead7cf] bg-white"
                      }`}
                    >
                      {line.image ? (
                        <button
                          type="button"
                          onClick={() => setZoomImage(line.image!)}
                          className="block h-14 w-14 min-w-[56px] shrink-0 overflow-hidden rounded-lg border border-[#dfc1b5] bg-white p-0.5"
                        >
                          <img src={line.image} alt={line.name} className="h-full w-full rounded-md object-contain" />
                        </button>
                      ) : (
                        <span className="flex h-14 w-14 min-w-[56px] shrink-0 items-center justify-center rounded-lg border border-[#dfc1b5] bg-[#f7f1ee] text-xs font-semibold text-[#9a5d52]">
                          {line.brand.slice(0, 2) || "IMG"}
                        </span>
                      )}

                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-xs font-semibold leading-4 text-[#2e1520]">
                          {line.brand} {line.name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#6b5a56]">{line.size || `SKU-${line.id}`}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center rounded-full bg-[#f4e2db] px-2 py-0.5 text-[11px] font-semibold text-[#2e1520]">
                            Ordered: {line.qty}
                          </span>
                          {lineMatched && (
                            <span className="text-[11px] font-semibold text-[#1d5634]">✓ Matched</span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">PACKED</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setPackedQty(order.id, line.id, currentPacked - 1)}
                            aria-label={`Decrease packed quantity for ${line.name}`}
                            className="flex h-9 w-8 items-center justify-center rounded-lg border border-[#dfc1b5] bg-white text-sm font-semibold text-[#2e1520]"
                          >
                            −
                          </button>
                          <input
                            type="number"
                            min="0"
                            max="99"
                            value={currentPacked}
                            onChange={(event) => setPackedQty(order.id, line.id, Number(event.target.value))}
                            aria-label={`Packed quantity for ${line.name} on order ${order.id}`}
                            className={`h-9 w-12 rounded-lg border text-center text-sm font-bold tabular-nums outline-none ${
                              lineMatched ? "border-[#1d5634] bg-[#dcefe2] text-[#1d5634]" : "border-[#dfc1b5] bg-white text-[#2e1520]"
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => setPackedQty(order.id, line.id, currentPacked + 1)}
                            aria-label={`Increase packed quantity for ${line.name}`}
                            className="flex h-9 w-8 items-center justify-center rounded-lg border border-[#dfc1b5] bg-white text-sm font-semibold text-[#2e1520]"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Courier & AWB Form */}
              <form action={setShipment} className="grid grid-cols-2 gap-2 rounded-xl border border-[#f1e4df] bg-[#fdfaf8] p-2.5">
                <input type="hidden" name="id" value={order.id} />
                <select name="courier" defaultValue={order.courier || ""} className={`${input} col-span-2 py-2 text-xs sm:col-span-1`}>
                  <option value="">Courier partner</option>
                  {COURIER_PARTNERS.map((courier) => <option key={courier}>{courier}</option>)}
                </select>
                <input name="awb" defaultValue={order.awb || ""} placeholder="AWB / Tracking #" className={`${input} col-span-1 py-2 text-xs`} />
                <button className="col-span-1 rounded-lg bg-[#2e1520] px-3 py-2 text-xs font-medium text-white">Save AWB</button>
              </form>

              {/* Notes Toggle */}
              <div>
                <button
                  type="button"
                  onClick={() => setNotesFor(notesFor === order.id ? null : order.id)}
                  className="text-xs font-medium text-[#9a5d52] underline underline-offset-4"
                >
                  Dispatch Notes ({order.notes.length})
                </button>
                {notesFor === order.id && (
                  <div className="mt-2 space-y-2">
                    {order.notes.map((note, index) => (
                      <p key={index} className="rounded-lg bg-[#f7f1ee] p-2 text-xs leading-4">{note.text}</p>
                    ))}
                    <form action={addOrderNote} className="flex gap-2">
                      <input type="hidden" name="id" value={order.id} />
                      <input name="text" required maxLength={500} placeholder="Add dispatch note…" className={`${input} min-w-0 flex-1 py-2 text-xs`} />
                      <button className="shrink-0 rounded-full bg-[#2e1520] px-3.5 py-2 text-xs font-medium text-white">Add</button>
                    </form>
                  </div>
                )}
              </div>

              {/* Action Buttons & Print Lock Status */}
              <div className="space-y-2 border-t border-[#f1e4df] pt-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  {wa ? (
                    <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-full border border-[#2f6b4a] px-3 py-1.5 text-xs font-medium text-[#2f6b4a]">
                      WhatsApp
                    </a>
                  ) : (
                    <span className="inline-flex rounded-full border border-[#dfc1b5] px-3 py-1.5 text-xs text-[#9a8a85]">WhatsApp</span>
                  )}
                  {order.email.trim() && (
                    <a
                      href={`https://mail.zoho.com/zm/#mail/compose?to=${encodeURIComponent(order.email.trim())}&subject=${encodeURIComponent(`Glova Cosmetics order #${order.id}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={copyEmail(order.id, order.email.trim())}
                      className="inline-flex items-center rounded-full border border-[#9a5d52] px-3 py-1.5 text-xs font-medium text-[#9a5d52]"
                    >
                      Email
                    </a>
                  )}
                  {copied === order.id && <span className="text-[11px] font-medium text-[#1d5634]">Copied</span>}
                  <button
                    type="button"
                    disabled={!unlocked || statusBusy === order.id}
                    onClick={() => advanceOrder(order)}
                    className={`ms-auto inline-flex items-center rounded-full px-4 py-1.5 text-xs font-semibold ${
                      unlocked ? "bg-[#2e1520] text-white" : "cursor-not-allowed border border-[#dfc1b5] text-[#9a8a85]"
                    }`}
                  >
                    {statusBusy === order.id ? "Saving…" : "Print / Barcode"}
                  </button>
                  {canDelete && (
                    <a
                      href={`/admin?tab=orders&delete=${order.id}`}
                      onClick={(event) => { if (!window.confirm(`Delete order #${order.id} permanently?`)) event.preventDefault(); }}
                      className="text-xs text-[#b2453a] underline"
                    >
                      Delete
                    </a>
                  )}
                </div>

                <p className={`text-[11px] ${isVerified ? "font-semibold text-[#1d5634]" : "text-[#8a5a50]"}`}>
                  {isVerified
                    ? "✓ Verified — ready to print invoice & box label"
                    : strictPrintLock
                      ? "Enter exact Packed Qty for all items to unlock print"
                      : "Print lock disabled"}
                </p>

                {notices[order.id]?.error ? (
                  <p className="inline-block rounded-full bg-[#f3e7c9] px-2.5 py-1 text-[10px] font-medium text-[#5b4310]">
                    ⚠ Email not sent: {notices[order.id].error}
                  </p>
                ) : notices[order.id]?.at ? (
                  <p className="inline-block rounded-full bg-[#dcefe2] px-2.5 py-1 text-[10px] font-semibold text-[#1d5634]">
                    ✓ Sent to Customer {new Date(notices[order.id].at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                  </p>
                ) : null}

                {(notices[order.id]?.at || notices[order.id]?.error) && (
                  <button
                    type="button"
                    disabled={notifyBusy === order.id}
                    onClick={() => resendNotice(order.id)}
                    className="ms-2 inline-block text-[11px] text-[#9a5d52] underline disabled:opacity-50"
                  >
                    {notifyBusy === order.id ? "Sending…" : "Resend"}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Desktop Table (md: and up — untouched) */}
      <div className={`${panel} hidden w-full max-w-full overflow-x-auto md:block`}>
        <table className="w-full min-w-[1400px] table-fixed text-left text-xs">
          <colgroup>
            <col className="w-[85px]" />
            <col className="w-[82px]" />
            <col className="w-[170px]" />
            <col className="w-[64px]" />
            <col className="w-[170px]" />
            <col className="w-[55px]" />
            <col className="w-[72px]" />
            <col className="w-[95px]" />
            <col className="w-[150px]" />
            <col className="w-[70px]" />
            <col className="w-[300px]" />
            <col className="w-[90px]" />
          </colgroup>
          <thead className="bg-[#f7f1ee] text-[10px] uppercase tracking-wider text-[#9a5d52]">
            <tr>
              {["ORDER #", "DATE", "CUSTOMER", "IMG", "PRODUCT TITLE", "ORDERED", "PACKED", "TOTAL", "COURIER & AWB", "NOTES", "ACTIONS", "STATUS"].map((label) => (
                <th key={label} className="px-2 py-1.5 font-semibold">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={12} className="p-10 text-center text-[#6b5a56]">No orders match.</td></tr>}
            {shown.map((order) => order.items.map((line, itemIndex) => (
              <tr key={`${order.id}-${line.id}-${itemIndex}`} className="border-t border-[#f1e4df] align-top">
                {itemIndex === 0 && <td rowSpan={order.items.length} className="px-2 py-1.5 font-semibold">#{order.id}</td>}
                {itemIndex === 0 && <td rowSpan={order.items.length} className="px-2 py-1.5 text-[#6b5a56]">{date(order.createdAt)}</td>}
                {itemIndex === 0 && (
                  <td rowSpan={order.items.length} className="px-2 py-1.5">
                    <p className="font-semibold">{order.name}</p>
                    <p className="mt-1 break-all text-[#6b5a56]">{order.email}</p>
                    <p className="mt-1">{order.phone || "—"}</p>
                    <p title={addressOnly(order.address)} className="mt-1 line-clamp-2 break-words leading-4 text-[#6b5a56]">{addressOnly(order.address)}</p>
                  </td>
                )}
                <td className="px-2 py-1.5">
                  {line.image ? (
                    <button
                      type="button"
                      onMouseEnter={(event) => showPreview(line.image!, event.currentTarget)}
                      onMouseLeave={() => setPreview(null)}
                      onClick={() => { setPreview(null); setZoomImage(line.image!); }}
                      className="block h-12 w-12 cursor-zoom-in overflow-hidden rounded-md border border-[#e8d8d2] bg-white"
                      title="Hover to preview · Click to lock zoom"
                    >
                      <img src={line.image} alt={line.name} className="h-12 w-12 rounded-md object-cover" />
                    </button>
                  ) : (
                    <span className="flex h-12 w-12 items-center justify-center rounded-md bg-[#f7f1ee] text-[#9a5d52]">{line.brand.slice(0, 2)}</span>
                  )}
                </td>
                <td className="px-2 py-1.5">
                  <p title={`${line.brand} ${line.name} · ${line.size}`} className="line-clamp-2 font-medium leading-4">{line.brand} {line.name}</p>
                  <p className="mt-1 text-[#6b5a56]">{line.size || `SKU-${line.id}`}</p>
                </td>
                <td className="px-2 py-1.5">
                  <span className="inline-flex min-w-6 justify-center rounded-full bg-[#f4e2db] px-1.5 py-0.5 font-semibold" aria-label={`Ordered quantity ${line.qty}`}>{line.qty}</span>
                </td>
                <td className="px-2 py-1.5">
                  <input
                    type="number"
                    min="0"
                    max="99"
                    value={packedQty(order.id, line.id)}
                    onChange={(event) => setPackedQty(order.id, line.id, Number(event.target.value))}
                    aria-label={`Packed quantity for ${line.name} on order ${order.id}`}
                    className={`w-14 rounded-lg border bg-white px-1.5 py-1 text-xs ${packedQty(order.id, line.id) === line.qty ? "border-[#1d5634] bg-[#dcefe2]" : "border-[#dfc1b5]"}`}
                  />
                  {packedQty(order.id, line.id) === line.qty && <span className="ms-1 inline text-[10px] font-medium text-[#1d5634]">✓</span>}
                </td>
                {itemIndex === 0 && (
                  <td rowSpan={order.items.length} className="px-2 py-1.5">
                    <p className="font-semibold">{money(order.total)}</p>
                    <p className="mt-1 text-[#6b5a56]">{order.payment === "card" ? "Card" : "COD"}</p>
                    {order.promo && <p className="mt-1 text-[#9a5d52]">{order.promo}</p>}
                    {canViewProfit && <p className="mt-1 text-[#1d5634]">Net {money(order.items.reduce((sum, item) => sum + (item.price - (costs[item.id] ?? 0)) * item.qty, 0))}</p>}
                  </td>
                )}
                {itemIndex === 0 && (
                  <td rowSpan={order.items.length} className="px-2 py-1.5">
                    <form action={setShipment} className="space-y-1">
                      <input type="hidden" name="id" value={order.id} />
                      <select name="courier" defaultValue={order.courier || ""} className={`${input} w-full py-1 text-[10px]`}>
                        <option value="">Courier partner</option>
                        {COURIER_PARTNERS.map((courier) => <option key={courier}>{courier}</option>)}
                      </select>
                      <input name="awb" defaultValue={order.awb || ""} placeholder="AWB / Tracking" className={`${input} w-full py-1 text-[10px]`} />
                      <button className="rounded-full bg-[#2e1520] px-2.5 py-1 text-[10px] text-white">Save</button>
                    </form>
                  </td>
                )}
                {itemIndex === 0 && (
                  <td rowSpan={order.items.length} className="px-2 py-1.5">
                    <button type="button" onClick={() => setNotesFor(notesFor === order.id ? null : order.id)} className="text-[#9a5d52] underline">Notes ({order.notes.length})</button>
                    {notesFor === order.id && (
                      <div className="mt-2 space-y-2">
                        {order.notes.map((note, index) => <p key={index} className="rounded bg-[#f7f1ee] p-2 leading-4">{note.text}</p>)}
                        <form action={addOrderNote} className="space-y-1">
                          <input type="hidden" name="id" value={order.id} />
                          <input name="text" required maxLength={500} placeholder="Dispatch note" className={`${input} w-full py-1 text-[10px]`} />
                          <button className="rounded-full bg-[#2e1520] px-3 py-1 text-[10px] text-white">Add</button>
                        </form>
                      </div>
                    )}
                  </td>
                )}
                {itemIndex === 0 && (
                  <td rowSpan={order.items.length} className="px-2 py-1.5">
                    <div className="flex flex-nowrap items-center gap-1.5 whitespace-nowrap">
                      {whatsappHref(order) ? (
                        <a href={whatsappHref(order)} target="_blank" rel="noopener noreferrer" onClick={(event) => event.stopPropagation()} className="inline-flex rounded-full border border-[#2f6b4a] px-2 py-1 text-[#2f6b4a]">WA</a>
                      ) : (
                        <span title="No phone on this order" className="inline-flex px-2 py-1 text-[#9a8a85]">WA</span>
                      )}
                      {order.email.trim() && (
                        <a href={`https://mail.zoho.com/zm/#mail/compose?to=${encodeURIComponent(order.email.trim())}&subject=${encodeURIComponent(`Glova Cosmetics order #${order.id}`)}`} target="_blank" rel="noopener noreferrer" onClick={copyEmail(order.id, order.email.trim())} className="inline-flex rounded-full border border-[#9a5d52] px-2 py-1 text-[#9a5d52]">Email</a>
                      )}
                      {copied === order.id && <span className="inline-flex text-[9px] text-[#1d5634]">Copied</span>}
                      <button
                        type="button"
                        disabled={!canPrint(order) || statusBusy === order.id}
                        onClick={() => advanceOrder(order)}
                        className={`inline-flex rounded-full px-2 py-1 text-[10px] font-medium ${canPrint(order) ? "bg-[#2e1520] text-white" : "cursor-not-allowed border border-[#dfc1b5] text-[#9a8a85]"}`}
                      >
                        {statusBusy === order.id ? "Saving…" : "Print / Barcode"}
                      </button>
                      {canDelete && (
                        <a href={`/admin?tab=orders&delete=${order.id}`} onClick={(event) => { if (!window.confirm(`Delete order #${order.id} permanently?`)) event.preventDefault(); }} className="inline-flex rounded-full px-2 py-1 text-[#b2453a] underline">Delete</a>
                      )}
                    </div>
                    <div className="mt-1 space-y-1">
                      <p title="Enter exact Packed Qty for all items to unlock print / أدخل الكمية المطابقة لتفعيل الطباعة" className={`text-[9px] leading-3 ${verified(order) ? "font-semibold text-[#1d5634]" : "text-[#8a5a50]"}`}>
                        {verified(order) ? "✓ Verified" : strictPrintLock ? "Enter exact Packed Qty for all items to unlock print / أدخل الكمية المطابقة لتفعيل الطباعة" : "Print lock disabled"}
                      </p>
                      {notices[order.id]?.error ? (
                        <p className="inline-block rounded-full bg-[#f3e7c9] px-2 py-1 text-[9px] font-medium text-[#5b4310]" title={notices[order.id].error}>⚠ Email not sent</p>
                      ) : notices[order.id]?.at ? (
                        <p className="inline-block rounded-full bg-[#dcefe2] px-2 py-1 text-[9px] font-semibold text-[#1d5634]">✓ Sent to Customer {new Date(notices[order.id].at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</p>
                      ) : null}
                      {(notices[order.id]?.at || notices[order.id]?.error) && (
                        <button type="button" disabled={notifyBusy === order.id} onClick={() => resendNotice(order.id)} className="block text-[9px] text-[#9a5d52] underline disabled:opacity-50">
                          {notifyBusy === order.id ? "Sending…" : "Resend"}
                        </button>
                      )}
                      {notices[order.id]?.error && <p className="text-[9px] leading-3 text-[#5b4310]">{notices[order.id].error}</p>}
                    </div>
                  </td>
                )}
                {itemIndex === 0 && (
                  <td rowSpan={order.items.length} className="px-2 py-1.5">
                    <span className={`inline-flex rounded-full px-2 py-1 text-[10px] font-semibold ${autoStatus(order).tone}`}>{autoStatus(order).label}</span>
                    <span className="mt-1 block text-[9px] text-[#6b5a56]">automatic</span>
                  </td>
                )}
              </tr>
            )))}
          </tbody>
        </table>
      </div>

      {preview && (
        <div className="pointer-events-none fixed z-[65] h-[180px] w-[180px] overflow-hidden rounded-xl border border-[#dfc1b5] bg-white shadow-2xl" style={{ left: preview.x, top: preview.y }}>
          <img src={preview.src} alt="Product preview" className="h-full w-full object-contain p-2" />
        </div>
      )}
      {zoomImage && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-white/95 p-4" onClick={() => setZoomImage("")}>
          <img src={zoomImage} alt="Full-size product inspection" onClick={(event) => event.stopPropagation()} className="max-h-[90vh] max-w-[95vw] rounded-xl border border-[#dfc1b5] bg-white object-contain shadow-2xl" />
        </div>
      )}

      {invoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2e1520]/60 p-3 sm:p-4" onClick={() => setInvoice(null)}>
          <section role="dialog" aria-modal="true" aria-label={`Invoice and barcode slip ${invoice.id}`} className="max-h-[90vh] w-[95vw] max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-serif text-2xl italic text-[#9a5d52]">Invoice &amp; Barcode Slip · #{invoice.id}</h2>
                <p className="mt-1 text-sm font-medium text-[#1d5634]">✓ Verified — all packed quantities match.</p>
              </div>
              <button type="button" onClick={() => setInvoice(null)} className="h-9 w-9 shrink-0 rounded-full border border-[#dfc1b5] text-xl">×</button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-[#fdf0eb] p-4 text-sm leading-6">
                <b>{invoice.name}</b><br />{invoice.email}<br />{invoice.phone}<br />Total: {money(invoice.total)}<br />Courier: {invoice.courier || "—"}<br />AWB: {invoice.awb || "—"}
              </div>
              <div className="rounded-xl border border-[#2e1520] p-3 text-center" dangerouslySetInnerHTML={{ __html: `${barcodeSvg(invoice.awb || `GLV-${invoice.id}`)}<p class="mt-2 text-xs font-semibold">${invoice.awb || `GLV-${invoice.id}`}</p>` }} />
            </div>
            <div className="mt-4 space-y-1 text-xs">
              {invoice.items.map((line) => (
                <p key={line.id} className="flex justify-between gap-2 border-b border-[#f1e4df] py-2">
                  <span>{line.brand} {line.name} · {line.size}</span>
                  <b className="shrink-0">{line.qty} / {packedQty(invoice.id, line.id)} verified</b>
                </p>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              <button type="button" onClick={() => printInvoice(invoice)} className="rounded-full bg-[#2e1520] px-5 py-2.5 text-xs text-white">Print Invoice</button>
              <button type="button" onClick={() => printBoxLabel(invoice)} className="rounded-full border border-[#9a5d52] px-5 py-2.5 text-xs text-[#9a5d52]">Print Box Label</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
