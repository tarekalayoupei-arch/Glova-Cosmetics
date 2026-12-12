"use client";

import { useEffect, useMemo, useState } from "react";
import type { Note, OrderLine, OrderStatus } from "@/lib/operations";
import type { MouseEvent } from "react";
import { addOrderNote, setOrderStatus, setShipment } from "./actions";
import ExportCsv from "./ExportCsv";
import { whatsappNumber } from "@/lib/phone";

/** Copies text to the clipboard; falls back to a temporary field where the Clipboard API is missing. */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* Fall through to the older method. */
  }
  try {
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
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

/** Copies the e-mail when its button is clicked and shows "Copied email" briefly beside it. */
function useCopiedEmail() {
  const [copied, setCopied] = useState<number | null>(null);
  useEffect(() => {
    if (copied === null) return;
    const timer = window.setTimeout(() => setCopied(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return {
    copied,
    copy: (id: number, email: string) => (event: MouseEvent<HTMLAnchorElement>) => {
      // Row clicks must not be triggered, and the address is copied in case Zoho asks for a login first.
      event.stopPropagation();
      setCopied(id);
      void copyText(email);
    },
  };
}

export type OrderView = {
  id: number; name: string; email: string; address: string; phone: string; total: number; createdAt: string;
  payment: "card" | "cod"; status: OrderStatus; promo: string; notes: Note[]; items: OrderLine[]; courier?: string; awb?: string;
};

const STATUS_AR: Record<OrderStatus, string> = { new: "قيد المراجعة", confirmed: "مؤكّد", packing: "يتم التجهيز", out: "في الطريق إليك", delivered: "تم التسليم", cancelled: "ملغى" };
const STATUS_TONE: Record<OrderStatus, string> = { new: "bg-[#9a5d52] text-white", confirmed: "bg-[#e9d9d2] text-[#2e1520]", packing: "bg-[#f3e7c9] text-[#5b4310]", out: "bg-[#dce8ef] text-[#1f4356]", delivered: "bg-[#dcefe2] text-[#1d5634]", cancelled: "bg-[#ececec] text-[#5c5c5c]" };

const panel = "rounded-2xl border border-[#dfc1b5]/60 bg-white shadow-xs";
const input = "rounded-lg border border-[#dfc1b5] bg-white px-3 py-2 text-sm outline-none focus:border-[#9a5d52]";
const dark = "rounded-full bg-[#2e1520] px-4 py-2 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-50";

function printDocument(title: string, body: string) {
  const win = window.open("", "_blank", "width=820,height=900");
  if (!win) return;
  win.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>body{font-family:Georgia,'Times New Roman',serif;color:#2e1520;margin:48px}h1{font-style:italic;color:#9a5d52;font-size:30px;margin:0}table{width:100%;border-collapse:collapse;margin-top:22px;font-family:Arial,sans-serif;font-size:13px}th,td{text-align:left;padding:8px;border-bottom:1px solid #dfc1b5}th{color:#9a5d52;text-transform:uppercase;font-size:11px;letter-spacing:.08em}.meta{font-family:Arial,sans-serif;font-size:13px;line-height:1.6;margin-top:16px}.total{text-align:right;font-family:Arial,sans-serif;font-size:14px;margin-top:14px;line-height:1.8}footer{margin-top:40px;font-family:Arial,sans-serif;font-size:11px;color:#6b5a56}@media print{body{margin:16mm}}</style></head><body>${body}</body></html>`);
  win.document.close();
  win.focus();
  win.print();
}

export default function OrdersModule({ orders, currency, statuses, costs = {}, canViewProfit = false }: { orders: OrderView[]; currency: string; statuses: { id: OrderStatus; label: string }[]; costs?: Record<number, number>; canViewProfit?: boolean }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [payment, setPayment] = useState("all");
  const [selected, setSelected] = useState<number[]>([]);
  const [invoice, setInvoice] = useState<OrderView | null>(null);
  const [notesFor, setNotesFor] = useState<number | null>(null);
  const { copied, copy: copyEmail } = useCopiedEmail();

  // A search result from the global search ("?q=#12") opens with that order in the filter.
  useEffect(() => {
    setQuery(new URLSearchParams(window.location.search).get("q") ?? "");
  }, []);

  const money = (fils: number) => `${currency}${(fils / 100).toFixed(2)}`;
  const date = (iso: string) => new Date(iso).toLocaleDateString("en-AE", { day: "numeric", month: "short", year: "numeric" });
  const statusLabel = (id: OrderStatus) => statuses.find((item) => item.id === id)?.label ?? id;

  const shown = useMemo(() => {
    const wanted = query.trim().toLowerCase();
    return orders.filter((order) => (status === "all" || order.status === status) && (payment === "all" || order.payment === payment)
      && (!wanted || `#${order.id} ${order.name} ${order.email} ${order.phone} ${order.address}`.toLowerCase().includes(wanted)));
  }, [orders, query, status, payment]);

  const toggle = (id: number) => setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));

  function whatsappHref(order: OrderView) {
    // The customer's number is enough to open WhatsApp; it may sit in the address of older orders.
    const digits = whatsappNumber(order.phone || order.address);
    if (!digits) return "";
    const dispatch = order.courier || order.awb ? ` Your Glova Cosmetics order #${order.id} is on the way via ${order.courier || "our delivery partner"}, Tracking: ${order.awb || "to be assigned"}.` : "";
    const text = `Hello ${order.name}, this is Glova Cosmetics. Your order #${order.id} is now: ${statusLabel(order.status)}. Total: ${money(order.total)}. Thank you for shopping with us!${dispatch}\nمرحباً ${order.name}، معك Glova Cosmetics. طلبك رقم ${order.id} أصبح الآن: ${STATUS_AR[order.status]}. الإجمالي: ${money(order.total)}. شكراً لتسوّقك معنا!`;
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  }

  function printOrder(order: OrderView, kind: "invoice" | "slip") {
    const linesTotal = order.items.reduce((sum, line) => sum + line.price * line.qty, 0);
    const head = `<h1>Glova Cosmetics</h1><div class="meta"><strong>${kind === "invoice" ? "Tax invoice" : "Packing slip"} · Order #${order.id}</strong><br>${date(order.createdAt)} · ${statusLabel(order.status)} · ${order.payment === "card" ? "Card / Apple Pay" : "Cash on Delivery"}${order.promo ? ` · Promo ${order.promo}` : ""}<br><br><strong>${order.name}</strong><br>${order.address.replace("[Card Payment - Pending]", "").replace(" · Phone:", "<br>Phone:")}${kind === "slip" && (order.courier || order.awb) ? `<br><strong>Courier:</strong> ${order.courier || "—"}<br><strong>AWB / Tracking:</strong> ${order.awb || "—"}` : ""}</div>`;
    const rows = order.items.map((line) => `<tr><td>${line.brand} ${line.name}${line.size ? ` · ${line.size}` : ""}</td><td>${line.qty}</td><td>${money(line.price)}</td><td>${money(line.price * line.qty)}</td></tr>`).join("");
    const totals = kind === "invoice"
      ? `<div class="total">Items: ${money(linesTotal)}<br>Delivery: ${money(order.total - linesTotal)}<br><strong>Total: ${money(order.total)}</strong></div>`
      : `<div class="total"><strong>${order.items.reduce((sum, line) => sum + line.qty, 0)} items to pack</strong></div>`;
    printDocument(`${kind === "invoice" ? "Invoice" : "Packing slip"} #${order.id}`, `${head}<table><thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Line total</th></tr></thead><tbody>${rows}</tbody></table>${totals}<footer>Glova Cosmetics · The Exchange Tower, Business Bay, Dubai · glova.ae</footer>`);
  }

  const csv = [["Order", "Date", "Name", "Email", "Phone", "Payment", "Status", "Promo", "Items", "Total (AED)", "Address"],
    ...shown.map((order) => [`#${order.id}`, date(order.createdAt), order.name, order.email, order.phone, order.payment === "card" ? "Card / Apple Pay" : "Cash on Delivery", statusLabel(order.status), order.promo, order.items.reduce((sum, line) => sum + line.qty, 0), (order.total / 100).toFixed(2), order.address])];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl italic text-[#9a5d52]">Orders</h1>
          <p className="mt-1 text-sm text-[#6b5a56]">{orders.length} orders · search by #, customer, phone or address, then update one or many.</p>
        </div>
        <ExportCsv filename="glova-orders.csv" rows={csv} label="Export CSV" />
      </div>
      <div className={`${panel} flex flex-wrap items-center gap-2 p-3`}>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search order #, name, phone…" aria-label="Search orders" className={`${input} min-w-52 flex-1`} />
        <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by status" className={input}>
          <option value="all">All statuses</option>
          {statuses.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
        <select value={payment} onChange={(event) => setPayment(event.target.value)} aria-label="Filter by payment" className={input}>
          <option value="all">All payment methods</option>
          <option value="card">Card / Apple Pay</option>
          <option value="cod">Cash on Delivery</option>
        </select>
      </div>
      {selected.length > 0 && (
        <form action={setOrderStatus} className={`${panel} flex flex-wrap items-center gap-3 border-[#9a5d52] bg-[#fbf5f2] p-3`}>
          <input type="hidden" name="ids" value={selected.join(",")} />
          <span className="text-sm font-medium">{selected.length} selected</span>
          <select name="status" defaultValue="confirmed" aria-label="New status" className={input}>
            {statuses.filter((item) => item.id !== "new").map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
          <button className={dark}>Update status</button>
          <button type="button" onClick={() => setSelected([])} className="text-xs text-[#9a5d52] underline underline-offset-4">Clear</button>
        </form>
      )}
      <div className={`${panel} overflow-x-auto`}>
        <table className="w-full min-w-[1450px] text-left text-[13px]">
          <thead className="bg-[#f7f1ee] text-[11px] uppercase tracking-wider text-[#9a5d52]">
            <tr>
              <th className="w-10 px-3 py-2"><input type="checkbox" aria-label="Select all shown orders" checked={shown.length > 0 && shown.every((order) => selected.includes(order.id))} onChange={() => setSelected(shown.every((order) => selected.includes(order.id)) ? [] : shown.map((order) => order.id))} className="accent-[#9a5d52]" /></th>
              <th className="px-3 py-2 font-semibold">Order</th><th className="px-3 py-2 font-semibold">Customer</th><th className="px-3 py-2 font-semibold">Payment</th><th className="px-3 py-2 font-semibold">Total</th><th className="px-3 py-2 font-semibold">Status</th><th className="px-3 py-2 font-semibold">Notes</th><th className="px-3 py-2 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={8} className="px-3 py-10 text-center text-[#6b5a56]">No orders match.</td></tr>}
            {shown.map((order) => (
              <tr key={order.id} className="border-t border-[#f1e4df] align-top">
                <td className="px-3 py-[var(--cell)]"><input type="checkbox" aria-label={`Select order ${order.id}`} checked={selected.includes(order.id)} onChange={() => toggle(order.id)} className="accent-[#9a5d52]" /></td>
                <td className="px-3 py-[var(--cell)]"><p className="font-semibold">#{order.id}</p><p className="text-xs text-[#6b5a56]">{date(order.createdAt)}</p><p className="text-xs text-[#6b5a56]">{order.items.reduce((sum, line) => sum + line.qty, 0)} items{order.promo ? ` · ${order.promo}` : ""}</p></td>
                <td className="px-3 py-[var(--cell)]"><p className="font-medium">{order.name}</p><p className="text-xs text-[#6b5a56]">{order.email}</p><p className="text-xs text-[#6b5a56]">{order.phone || "—"}</p></td>
                <td className="px-3 py-[var(--cell)]"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${order.payment === "card" ? "bg-[#2e1520] text-white" : "bg-[#e9d9d2] text-[#2e1520]"}`}>{order.payment === "card" ? "Card / Apple Pay" : "Cash on Delivery"}</span></td>
                <td className="px-3 py-[var(--cell)] font-semibold tabular-nums">{money(order.total)}{canViewProfit && <span className="mt-1 block text-[10px] font-normal text-[#1d5634]">Net {currency}{(order.items.reduce((sum, line) => sum + (line.price - (costs[line.id] ?? 0)) * line.qty, 0) / 100).toFixed(2)} · Margin {order.items.reduce((sum, line) => sum + line.price * line.qty, 0) > 0 ? Math.round(order.items.reduce((sum, line) => sum + (line.price - (costs[line.id] ?? 0)) * line.qty, 0) / order.items.reduce((sum, line) => sum + line.price * line.qty, 0) * 100) : 0}%</span>}</td>
                <td className="px-3 py-[var(--cell)]">
                  <form action={setOrderStatus} className="flex items-center gap-2">
                    <input type="hidden" name="id" value={order.id} />
                    <select name="status" defaultValue={order.status} aria-label={`Status of order ${order.id}`} className={`${input} py-1.5`}>
                      {statuses.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                    </select>
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${order.status === "delivered" ? "bg-[#1d5634]" : order.status === "cancelled" ? "bg-[#9a9a9a]" : "bg-[#9a5d52]"}`} aria-hidden="true" />
                  </form>
                  <form action={setShipment} className="mt-2 space-y-1.5 rounded-lg bg-[#fdf0eb] p-2">
                    <input type="hidden" name="id" value={order.id} />
                    <select name="courier" defaultValue={order.courier || ""} aria-label={`Courier for order ${order.id}`} className={`${input} w-full py-1.5 text-xs`}><option value="">Courier partner</option>{["In-House Dubai Driver", "Quiqup", "Aramex", "Jeebly", "Fetchr / SMSA", "Other"].map((courier) => <option key={courier}>{courier}</option>)}</select>
                    <input name="awb" defaultValue={order.awb || ""} placeholder="AWB / Tracking Number" aria-label={`Tracking number for order ${order.id}`} className={`${input} w-full py-1.5 text-xs`} />
                    <button className="rounded-full bg-[#2e1520] px-3 py-1 text-[10px] text-white">Save shipment</button>
                  </form>
                </td>
                <td className="px-3 py-[var(--cell)]">
                  <button type="button" onClick={() => setNotesFor(notesFor === order.id ? null : order.id)} aria-expanded={notesFor === order.id} className="text-xs text-[#9a5d52] underline underline-offset-4">
                    Notes ({order.notes.length})
                  </button>
                  {notesFor === order.id && (
                    <div className="mt-2 w-64 space-y-2">
                      {order.notes.map((note, index) => <p key={index} className="rounded-lg bg-[#f7f1ee] p-2 text-xs leading-5"><span className="block text-[11px] text-[#9a5d52]">{date(note.at)}</span>{note.text}</p>)}
                      <form action={addOrderNote} className="flex gap-2">
                        <input type="hidden" name="id" value={order.id} />
                        <input name="text" required maxLength={500} placeholder="Courier tracking, delivery slot…" aria-label={`New note for order ${order.id}`} className={`${input} flex-1 py-1.5`} />
                        <button className="shrink-0 rounded-full bg-[#2e1520] px-3 py-1.5 text-xs text-white">Add</button>
                      </form>
                    </div>
                  )}
                </td>
                <td className="px-3 py-[var(--cell)]">
                  <div className="flex flex-wrap gap-2">
                    {whatsappHref(order) ? (
                      <a href={whatsappHref(order)} target="_blank" rel="noopener noreferrer" onClick={(event) => event.stopPropagation()} title="Message this customer on WhatsApp" className="rounded-full border border-[#2f6b4a] px-3 py-1.5 text-xs font-medium text-[#2f6b4a] transition hover:bg-[#2f6b4a] hover:text-white">WhatsApp</a>
                    ) : (
                      <span title="No phone number was provided with this order" className="rounded-full border border-[#dfc1b5] px-3 py-1.5 text-xs text-[#9a8a85]">WhatsApp</span>
                    )}
                    {order.email.trim() ? (
                      <a href={`https://mail.zoho.com/zm/#mail/compose?to=${encodeURIComponent(order.email.trim())}&subject=${encodeURIComponent(`Glova Cosmetics order #${order.id}`)}`} target="_blank" rel="noopener noreferrer" onClick={copyEmail(order.id, order.email.trim())} title="Compose in Zoho Mail — the e-mail address is copied as well" className="rounded-full border border-[#9a5d52] px-3 py-1.5 text-xs font-medium text-[#9a5d52] transition hover:bg-[#9a5d52] hover:text-white">Email</a>
                    ) : (
                      <span title="No e-mail address was provided with this order" className="rounded-full border border-[#dfc1b5] px-3 py-1.5 text-xs text-[#9a8a85]">Email</span>
                    )}
                      {copied === order.id && <span role="status" className="rounded-full bg-[#2e1520] px-2 py-0.5 text-[10px] font-medium text-white">Copied email</span>}
                    <button type="button" onClick={() => setInvoice(order)} className="rounded-full border border-[#dfc1b5] px-3 py-1.5 text-xs font-medium transition hover:border-[#9a5d52] hover:text-[#9a5d52]">Invoice</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {invoice && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#2e1520]/60 p-4 backdrop-blur-sm" onClick={() => setInvoice(null)}>
          <div role="dialog" aria-modal="true" aria-label={`Invoice for order ${invoice.id}`} className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-serif text-2xl italic text-[#9a5d52]">Invoice & packing slip · #{invoice.id}</h2>
              <button type="button" onClick={() => setInvoice(null)} aria-label="Close" className="h-9 w-9 rounded-full border border-[#dfc1b5] text-xl leading-none">×</button>
            </div>
            <div className="mt-4 rounded-xl border border-[#dfc1b5]/60 p-4 text-sm">
              <p className="font-semibold">{invoice.name} · {money(invoice.total)}</p>
              <p className="mt-1 text-[#6b5a56]">{invoice.email} · {invoice.phone || "no phone"} · {statusLabel(invoice.status)}</p>
              <ul className="mt-3 space-y-1">
                {invoice.items.map((line) => <li key={line.id} className="flex justify-between gap-3"><span>{line.qty} × {line.brand} {line.name}</span><span className="tabular-nums">{money(line.price * line.qty)}</span></li>)}
              </ul>
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              <button type="button" onClick={() => printOrder(invoice, "invoice")} className="rounded-full bg-[#2e1520] px-5 py-2.5 text-xs font-medium text-white">Print invoice</button>
              <button type="button" onClick={() => printOrder(invoice, "slip")} className="rounded-full border border-[#9a5d52] px-5 py-2.5 text-xs font-medium text-[#9a5d52]">Print packing slip</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
