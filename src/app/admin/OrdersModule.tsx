"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { MouseEvent } from "react";
import type { DeliveryAttempt, Note, OrderLine, OrderStatus } from "@/lib/operations";
import {
  addOrderNote,
  advanceOrderAndNotify,
  deleteDriverAction,
  dispatchOrderOutForDelivery,
  generateDriverPinAction,
  getAdminOrdersDeliveryLedger,
  getDriversRoster,
  resendCustomerNotification,
  saveDriverAction,
  setDriverStatusAction,
  setShipment,
  settleCodOrderCash,
  settleDriverCodCashAction,
  updateCourierPortalPinAction,
} from "./actions";
import type { AdminOrderDeliveryEntry, DriverActionResult } from "./actions";
import type { Driver, DriverStatus } from "@/lib/operations";
import ExportCsv from "./ExportCsv";
import { whatsappNumber } from "@/lib/phone";

export type OrderItem = OrderLine & { image?: string };
export type OrderView = {
  id: number;
  name: string;
  email: string;
  address: string;
  phone: string;
  total: number;
  createdAt: string;
  payment: "card" | "cod";
  status: OrderStatus;
  promo: string;
  notes: Note[];
  items: OrderItem[];
  courier?: string;
  awb?: string;
  waybill?: string;
  deliveryOtp?: string;
  codSettled?: boolean;
  codSettledAt?: string;
  codSettledBy?: string;
  deliveredAt?: string;
  deliveredByDriverId?: string;
  deliveredByDriverName?: string;
  /** Warehouse → driver parcel pickup scan reconciliation. */
  driverPickedUpAt?: string;
  driverPickedUpBy?: string;
  deliveryMethod?: "otp" | "leave_at_door" | "";
  podPhoto?: string;
  podGps?: string;
  podTimestamp?: string;
  deliveryAttempts?: DeliveryAttempt[];
};

const STATUS_AR: Record<OrderStatus, string> = {
  new: "قيد المراجعة",
  confirmed: "مؤكّد",
  packing: "يتم التجهيز",
  out: "في الطريق إليك",
  delivered: "تم التسليم",
  cancelled: "ملغى",
};
const input = "rounded-lg border border-[#dfc1b5] bg-white px-2 py-1 text-xs outline-none focus:border-[#9a5d52]";
const panel = "rounded-2xl border border-[#dfc1b5]/60 bg-white shadow-xs";

function fallbackWaybill(orderId: number, createdAt?: string): string {
  const year = createdAt ? new Date(createdAt).getUTCFullYear() || 2026 : 2026;
  return `G-${year}-${String(100 + Math.max(1, orderId)).padStart(5, "0")}`;
}

async function copyText(text: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fallback */
  }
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

function barcodeSvg(value: string, heightPx = 56) {
  const text = value.toUpperCase().replace(/[^0-9A-Z .$\-\/+%]/g, "-").slice(0, 32) || "ORDER";
  const encoded = `*${text}*`;
  let x = 10;
  const bars: string[] = [];
  for (const char of encoded) {
    const pattern = CODE39[char] || CODE39["-"];
    for (let index = 0; index < 9; index++) {
      const width = pattern[index] === "1" ? 3 : 1;
      if (index % 2 === 0) bars.push(`<rect x="${x}" y="0" width="${width}" height="60" fill="#111"/>`);
      x += width;
    }
    x += 1;
  }
  const totalWidth = x + 10;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} 64" preserveAspectRatio="xMidYMid meet" style="width:100%;max-width:100%;height:${heightPx}px;display:block" role="img" aria-label="Barcode ${text}">${bars.join("")}</svg>`;
}

/** Pure ISO/IEC 18004 Version-1-L QR Code SVG generator (supports up to 17 ASCII bytes such as G-2026-00101). */
function qrCodeSvg(value: string, sizePx = 74): string {
  const bytes = Array.from(new TextEncoder().encode((value || "G-2026-00101").trim().slice(0, 17)));
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);
  const maxDataBits = 19 * 8;
  for (let i = 0; i < 4 && bits.length < maxDataBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const dataCodewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i + b];
    dataCodewords.push(byte);
  }
  const pads = [0xec, 0x11];
  let padIdx = 0;
  while (dataCodewords.length < 19) {
    dataCodewords.push(pads[padIdx % 2]);
    padIdx++;
  }

  // GF(256) Reed-Solomon 7 EC codewords (primitive polynomial 0x11d)
  const gfExp = new Uint8Array(512);
  const gfLog = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    gfExp[i] = x;
    gfLog[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) gfExp[i] = gfExp[i - 255];
  const gfMul = (a: number, b: number) => (a === 0 || b === 0 ? 0 : gfExp[gfLog[a] + gfLog[b]]);

  let gen = [1];
  for (let i = 0; i < 7; i++) {
    const next = new Array(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j++) {
      next[j] ^= gen[j];
      next[j + 1] ^= gfMul(gen[j], gfExp[i]);
    }
    gen = next;
  }

  const ec = new Array(7).fill(0);
  for (const cw of dataCodewords) {
    const factor = cw ^ ec[0];
    ec.shift();
    ec.push(0);
    for (let j = 0; j < 7; j++) ec[j] ^= gfMul(gen[j + 1], factor);
  }

  const allCodewords = [...dataCodewords, ...ec];
  const N = 21;
  const modules: boolean[][] = Array.from({ length: N }, () => Array(N).fill(false));
  const isFunc: boolean[][] = Array.from({ length: N }, () => Array(N).fill(false));

  const placeFinder = (r0: number, c0: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || r >= N || c < 0 || c >= N) continue;
        const dark =
          dr >= 0 &&
          dr <= 6 &&
          dc >= 0 &&
          dc <= 6 &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        modules[r][c] = dark;
        isFunc[r][c] = true;
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, N - 7);
  placeFinder(N - 7, 0);

  for (let i = 8; i < N - 8; i++) {
    modules[6][i] = i % 2 === 0;
    isFunc[6][i] = true;
    modules[i][6] = i % 2 === 0;
    isFunc[i][6] = true;
  }

  // Reserve format info & dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      isFunc[8][i] = true;
      isFunc[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    isFunc[8][N - 1 - i] = true;
    isFunc[N - 1 - i][8] = true;
  }
  modules[N - 8][8] = true;
  isFunc[N - 8][8] = true;

  // Place data + EC bits upward/downward in 2-col strips with Mask 0 ((r + c) % 2 === 0)
  let bitIdx = 0;
  const totalBits = allCodewords.length * 8;
  let upward = true;
  for (let right = N - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < N; vert++) {
      const r = upward ? N - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFunc[r][c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          dark = ((allCodewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx++;
        }
        if ((r + c) % 2 === 0) dark = !dark;
        modules[r][c] = dark;
      }
    }
    upward = !upward;
  }

  // BCH(15,5) format bits for Level L (01) + Mask 000 => data = 0b01000
  const fmtData = 0b01000;
  let rem = fmtData << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  }
  const formatBits = ((fmtData << 10) | rem) ^ 0x5412;
  const getFmtBit = (i: number) => ((formatBits >>> i) & 1) === 1;

  for (let i = 0; i <= 5; i++) modules[8][i] = getFmtBit(i);
  modules[8][7] = getFmtBit(6);
  modules[8][8] = getFmtBit(7);
  modules[7][8] = getFmtBit(8);
  for (let i = 9; i < 15; i++) modules[14 - i][8] = getFmtBit(i);

  for (let i = 0; i < 8; i++) modules[8][N - 1 - i] = getFmtBit(i);
  for (let i = 8; i < 15; i++) modules[N - 15 + i][8] = getFmtBit(i);

  const rects: string[] = [];
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (modules[r][c]) rects.push(`<rect x="${c + 2}" y="${r + 2}" width="1" height="1" fill="#111"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${N + 4} ${N + 4}" width="${sizePx}" height="${sizePx}" style="width:${sizePx}px;height:${sizePx}px;display:block;background:#fff" shape-rendering="crispEdges" role="img" aria-label="QR ${value}"><rect width="${N + 4}" height="${N + 4}" fill="#fff"/>${rects.join("")}</svg>`;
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

export default function OrdersModule({
  orders,
  currency,
  statuses,
  costs = {},
  isGuest = false,
  canViewProfit = false,
  canDelete = false,
  trn = "",
  strictPrintLock = true,
}: {
  orders: OrderView[];
  currency: string;
  statuses: { id: OrderStatus; label: string }[];
  costs?: Record<number, number>;
  /** Guest preview: per-order net profit and margin figures are never rendered. */
  isGuest?: boolean;
  canViewProfit?: boolean;
  canDelete?: boolean;
  trn?: string;
  strictPrintLock?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [payment, setPayment] = useState("all");
  const [onlyUnsettledCod, setOnlyUnsettledCod] = useState(false);
  const [invoice, setInvoice] = useState<OrderView | null>(null);
  const [notesFor, setNotesFor] = useState<number | null>(null);
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [statusBusy, setStatusBusy] = useState<number | null>(null);
  const [notifyBusy, setNotifyBusy] = useState<number | null>(null);
  const [settlingBusy, setSettlingBusy] = useState<number | null>(null);
  const [dispatchBusy, setDispatchBusy] = useState<number | null>(null);

  const [ledger, setLedger] = useState<Record<number, AdminOrderDeliveryEntry>>({});
  const [courierPin, setCourierPin] = useState("");
  const [courierPinFromEnv, setCourierPinFromEnv] = useState(false);
  const [editingPin, setEditingPin] = useState(false);
  const [pinDraft, setPinDraft] = useState("");
  const [pinToast, setPinToast] = useState("");
  const [copiedOtpId, setCopiedOtpId] = useState<number | null>(null);
  const [copiedReviewId, setCopiedReviewId] = useState<number | null>(null);

  // In-house driver roster (unlimited drivers, managed 100% inside /admin)
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [driversOpen, setDriversOpen] = useState(false);
  const [driversBusy, setDriversBusy] = useState(false);
  const [driversToast, setDriversToast] = useState("");
  const [driversError, setDriversError] = useState("");
  const [editingDriver, setEditingDriver] = useState<Driver | null>(null);
  const [driverForm, setDriverForm] = useState({ id: "", name: "", phone: "", vehicle: "", pin: "", status: "active" as DriverStatus });
  const [settleDriverBusy, setSettleDriverBusy] = useState<string | null>(null);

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
      try {
        localStorage.setItem("glova_pick_pack", JSON.stringify(packed));
      } catch {
        /* private storage may be unavailable */
      }
    }
  }, [packed, packedReady]);

  useEffect(() => {
    let active = true;
    getAdminOrdersDeliveryLedger()
      .then((res) => {
        if (!active) return;
        setLedger(res.entries);
        setCourierPin(res.courierPin);
        setPinDraft(res.courierPin);
        setCourierPinFromEnv(res.courierPinFromEnv);
        setDrivers(res.drivers ?? []);
      })
      .catch(() => {
        /* Fallback to server props if ledger query fails */
      });
    return () => {
      active = false;
    };
  }, [orders]);

  useEffect(() => {
    if (copiedOtpId === null) return;
    const t = window.setTimeout(() => setCopiedOtpId(null), 1800);
    return () => window.clearTimeout(t);
  }, [copiedOtpId]);

  /** 1-click review link for the first product in a Delivered order — ready to paste into WhatsApp. */
  function reviewLinkFor(order: OrderView) {
    const first = order.items[0];
    if (!first) return "";
    const origin = typeof window !== "undefined" ? window.location.origin : "https://glova.ae";
    return `${origin}/products/${first.id}?review=${order.id}`;
  }

  async function copyReviewLink(order: OrderView) {
    const link = reviewLinkFor(order);
    if (!link) return;
    await copyText(link);
    setCopiedReviewId(order.id);
  }

  useEffect(() => {
    if (copiedReviewId === null) return;
    const t = window.setTimeout(() => setCopiedReviewId(null), 1800);
    return () => window.clearTimeout(t);
  }, [copiedReviewId]);

  // Merge live Glova Waybill, Customer OTP, POD & COD Cash Settlement state onto orders
  const enrichedOrders = useMemo(
    () =>
      orders.map((order) => {
        const entry = ledger[order.id];
        const waybill = entry?.waybill || order.waybill || fallbackWaybill(order.id, order.createdAt);
        const effPayment = entry?.payment ?? order.payment;
        const effStatus = entry?.status ?? order.status;
        return {
          ...order,
          status: effStatus,
          payment: effPayment,
          waybill,
          awb: entry?.awb || order.awb || waybill,
          courier: entry?.courier || order.courier || "",
          deliveryOtp: entry?.deliveryOtp || order.deliveryOtp || "—",
          codSettled:
            effPayment === "card"
              ? true
              : Boolean(entry ? entry.codSettled : (order.codSettled ?? false)),
          codSettledAt: entry?.codSettledAt || order.codSettledAt || "",
          codSettledBy: entry?.codSettledBy || order.codSettledBy || "",
          deliveredAt: entry?.deliveredAt || order.deliveredAt || "",
          deliveredByDriverId: entry?.deliveredByDriverId || order.deliveredByDriverId || "",
          deliveredByDriverName: entry?.deliveredByDriverName || order.deliveredByDriverName || "",
          driverPickedUpAt: entry?.driverPickedUpAt || order.driverPickedUpAt || "",
          driverPickedUpBy: entry?.driverPickedUpBy || order.driverPickedUpBy || "",
          deliveryMethod: (entry?.deliveryMethod || order.deliveryMethod || "") as "" | "otp" | "leave_at_door",
          podPhoto: entry?.podPhoto || order.podPhoto || "",
          podGps: entry?.podGps || order.podGps || "",
          podTimestamp: entry?.podTimestamp || order.podTimestamp || "",
          deliveryAttempts: entry?.deliveryAttempts ?? order.deliveryAttempts ?? [],
        };
      }),
    [orders, ledger],
  );

  // Warehouse dispatch count vs mandatory driver pickup scans: the live handover reconciliation.
  const pickupStats = useMemo(() => {
    let ready = 0;
    let dispatched = 0;
    let scanned = 0;
    for (const order of enrichedOrders) {
      if (order.status === "packing") ready += 1;
      if (order.status !== "out") continue;
      dispatched += 1;
      if (order.driverPickedUpAt && !Number.isNaN(Date.parse(order.driverPickedUpAt))) scanned += 1;
    }
    return { ready, dispatched, scanned, matched: dispatched > 0 && scanned >= dispatched };
  }, [enrichedOrders]);
  const pickupPercent = pickupStats.dispatched ? Math.round((pickupStats.scanned / pickupStats.dispatched) * 100) : 0;

  // Strict COD Cash Liability Accounting Summary (Delivered COD orders where !codSettled)
  const unsettledCodOrders = useMemo(
    () =>
      enrichedOrders.filter(
        (order) => order.status === "delivered" && order.payment === "cod" && !order.codSettled,
      ),
    [enrichedOrders],
  );
  const unsettledCodTotalFils = useMemo(
    () => unsettledCodOrders.reduce((sum, order) => sum + order.total, 0),
    [unsettledCodOrders],
  );

  // Per-driver COD cash liability: Finance sees exactly who is holding how much cash.
  const unsettledByDriver = useMemo(() => {
    const driverNameFor = (order: OrderView) => {
      const roster = drivers.find((driver) => driver.id === order.deliveredByDriverId);
      if (roster) return roster.name;
      if (order.deliveredByDriverName) return order.deliveredByDriverName;
      if (order.courier && order.courier !== "In-House Dubai Driver") return `${order.courier} (3rd Party)`;
      return "Unassigned / Dispatch";
    };
    const map = new Map<string, { key: string; name: string; count: number; totalFils: number }>();
    for (const order of unsettledCodOrders) {
      const key = (order.deliveredByDriverId || "").trim() || "unassigned";
      const name = driverNameFor(order);
      const bucket = map.get(key);
      if (bucket) {
        bucket.count += 1;
        bucket.totalFils += order.total;
      } else {
        map.set(key, { key, name, count: 1, totalFils: order.total });
      }
    }
    return [...map.values()].sort((a, b) => b.totalFils - a.totalFils);
  }, [unsettledCodOrders, drivers]);

  const activeDrivers = useMemo(() => drivers.filter((driver) => driver.status === "active"), [drivers]);
  const money = (fils: number) => `${currency}${(fils / 100).toFixed(2)}`;
  const date = (iso: string) => iso.slice(0, 10);
  const statusLabel = (id: OrderStatus) => statuses.find((item) => item.id === id)?.label ?? id;
  const packedQty = (orderId: number, lineId: number) => packed[String(orderId)]?.[lineId] ?? 0;
  const verified = (order: OrderView) => order.items.length > 0 && order.items.every((line) => packedQty(order.id, line.id) === line.qty);
  const canPrint = (order: OrderView) => !strictPrintLock || verified(order);

  const shown = useMemo(() => {
    const wanted = query.toLowerCase().trim();
    return enrichedOrders.filter((order) => {
      if (onlyUnsettledCod && !(order.status === "delivered" && order.payment === "cod" && !order.codSettled)) {
        return false;
      }
      if (status !== "all" && order.status !== status) return false;
      if (payment !== "all" && order.payment !== payment) return false;
      if (!wanted) return true;
      return `#${order.id} ${order.waybill} ${order.awb} ${order.name} ${order.email} ${order.phone} ${order.address}`
        .toLowerCase()
        .includes(wanted);
    });
  }, [enrichedOrders, query, status, payment, onlyUnsettledCod]);

  const setPackedQty = (orderId: number, lineId: number, value: number) =>
    setPacked((current) => ({
      ...current,
      [orderId]: { ...current[orderId], [lineId]: Math.max(0, Math.min(99, Number.isFinite(value) ? value : 0)) },
    }));
  const addressOnly = (address: string) =>
    address
      .replace(/^\[Card Payment - Pending\]\s*/i, "")
      .replace(/\s*·?\s*Phone:\s*[^·\n]+/gi, "")
      .trim();

  const autoStatus = (order: OrderView) =>
    order.status === "cancelled"
      ? { label: "Cancelled", tone: "bg-[#ececec] text-[#8a2f25]" }
      : order.status === "delivered"
        ? { label: "Delivered", tone: "bg-[#dcefe2] text-[#1d5634]" }
        : order.status === "out"
          ? { label: "Out for Delivery", tone: "bg-[#dce8ef] text-[#1f4356]" }
          : order.status === "packing"
            ? { label: "Packed", tone: "bg-[#f4e2db] text-[#9a5d52]" }
            : { label: "Pending", tone: "bg-[#f3e7c9] text-[#5b4310]" };

  function showPreview(src: string, element: HTMLElement) {
    const rect = element.getBoundingClientRect();
    setPreview({
      src,
      x: Math.min(window.innerWidth - 192, rect.right + 10),
      y: Math.max(8, Math.min(window.innerHeight - 192, rect.top - 8)),
    });
  }

  function advanceOrder(order: OrderView) {
    if (strictPrintLock && !verified(order)) return;
    setStatusBusy(order.id);
    startTransition(async () => {
      const result = await advanceOrderAndNotify(order.id, order.courier ? "out" : "packing");
      setLedger((prev) => ({
        ...prev,
        [order.id]: {
          ...(prev[order.id] ?? {
            waybill: order.waybill || fallbackWaybill(order.id, order.createdAt),
            awb: order.awb || order.waybill || fallbackWaybill(order.id, order.createdAt),
            courier: order.courier || "",
            status: order.courier ? "out" : "packing",
            payment: order.payment,
            deliveryOtp: order.deliveryOtp || "—",
            codSettled: order.payment === "card",
            codSettledAt: "",
            codSettledBy: "",
            deliveredAt: "",
            deliveryMethod: "",
            podPhoto: "",
            podGps: "",
            podTimestamp: "",
            deliveryAttempts: [],
          }),
          status: order.courier ? "out" : "packing",
          customerNotifiedStatus: result.status,
          customerNotifiedAt: result.at,
          customerNotifyError: result.error,
        },
      }));
      setInvoice(order);
      router.refresh();
      setStatusBusy(null);
    });
  }

  function handleDispatchOut(order: OrderView) {
    setDispatchBusy(order.id);
    startTransition(async () => {
      const res = await dispatchOrderOutForDelivery(order.id, order.courier || "In-House Dubai Driver");
      if (res.ok) {
        setLedger((prev) => ({
          ...prev,
          [order.id]: {
            ...(prev[order.id] ?? {
              waybill: res.waybill,
              awb: res.waybill,
              courier: order.courier || "In-House Dubai Driver",
              status: "out",
              payment: order.payment,
              deliveryOtp: order.deliveryOtp || "—",
              codSettled: order.payment === "card",
              codSettledAt: "",
              codSettledBy: "",
              deliveredAt: "",
              deliveryMethod: "",
              podPhoto: "",
              podGps: "",
              podTimestamp: "",
              deliveryAttempts: [],
              customerNotifiedStatus: "out",
              customerNotifiedAt: "",
              customerNotifyError: "",
            }),
            status: "out",
            waybill: res.waybill,
            courier: order.courier || "In-House Dubai Driver",
          },
        }));
        router.refresh();
      }
      setDispatchBusy(null);
    });
  }

  function handleSettleCod(orderId: number) {
    if (settlingBusy === orderId) return;
    setSettlingBusy(orderId);
    startTransition(async () => {
      const res = await settleCodOrderCash(orderId);
      if (res.ok) {
        setLedger((prev) => ({
          ...prev,
          [orderId]: {
            ...prev[orderId],
            codSettled: true,
            codSettledAt: res.settledAt,
            codSettledBy: res.settledBy,
          },
        }));
        router.refresh();
      }
      setSettlingBusy(null);
    });
  }

  function handleSettleDriverCash(key: string) {
    if (settleDriverBusy === key) return;
    setSettleDriverBusy(key);
    startTransition(async () => {
      const res = await settleDriverCodCashAction(key);
      if (res.ok) {
        setLedger((prev) => {
          const next = { ...prev };
          for (const order of unsettledCodOrders) {
            const holder = (order.deliveredByDriverId || "").trim() || "unassigned";
            if (holder !== key) continue;
            next[order.id] = {
              ...next[order.id],
              codSettled: true,
              codSettledAt: new Date().toISOString(),
              codSettledBy: res.driverName ? `Finance (${res.driverName})` : "Finance",
            };
          }
          return next;
        });
        setDriversToast(
          `✓ Settled AED ${(res.settledTotalFils / 100).toFixed(2)} from ${res.driverName} (${res.settledCount} ${
            res.settledCount === 1 ? "order" : "orders"
          })`,
        );
        window.setTimeout(() => setDriversToast(""), 3500);
        router.refresh();
      }
      setSettleDriverBusy(null);
    });
  }

  function resetDriverForm() {
    setEditingDriver(null);
    setDriverForm({ id: "", name: "", phone: "", vehicle: "", pin: "", status: "active" });
    setDriversError("");
  }

  function openAddDriver() {
    setEditingDriver(null);
    setDriverForm({ id: "", name: "", phone: "", vehicle: "", pin: "", status: "active" });
    setDriversError("");
  }

  function openEditDriver(driver: Driver) {
    setEditingDriver(driver);
    setDriverForm({
      id: driver.id,
      name: driver.name,
      phone: driver.phone,
      vehicle: driver.vehicle,
      pin: driver.pin,
      status: driver.status,
    });
    setDriversError("");
  }

  function applyDriverResult(res: DriverActionResult) {
    if (!res.ok) {
      setDriversError(res.error || "Could not save driver.");
      return false;
    }
    setDrivers(res.drivers);
    setDriversError("");
    return true;
  }

  function handleSaveDriver() {
    if (driversBusy) return;
    if (!driverForm.name.trim()) {
      setDriversError("Driver full name is required.");
      return;
    }
    if (!/^\d{4}$/.test(driverForm.pin.trim())) {
      setDriversError("Driver PIN must be exactly 4 digits.");
      return;
    }
    setDriversBusy(true);
    startTransition(async () => {
      const res = await saveDriverAction({
        id: driverForm.id || undefined,
        name: driverForm.name,
        phone: driverForm.phone,
        vehicle: driverForm.vehicle,
        pin: driverForm.pin,
        status: driverForm.status,
      });
      if (applyDriverResult(res)) {
        setDriversToast(editingDriver ? `✓ ${driverForm.name.trim()} updated` : `✓ ${driverForm.name.trim()} added to the roster`);
        window.setTimeout(() => setDriversToast(""), 3200);
        resetDriverForm();
        router.refresh();
      }
      setDriversBusy(false);
    });
  }

  function handleToggleDriver(driver: Driver) {
    if (driversBusy) return;
    setDriversBusy(true);
    startTransition(async () => {
      const res = await setDriverStatusAction(driver.id, driver.status === "active" ? "suspended" : "active");
      if (applyDriverResult(res)) {
        setDriversToast(driver.status === "active" ? `⛔ ${driver.name} suspended` : `✓ ${driver.name} re-activated`);
        window.setTimeout(() => setDriversToast(""), 3200);
        router.refresh();
      }
      setDriversBusy(false);
    });
  }

  function handleDeleteDriver(driver: Driver) {
    if (driversBusy) return;
    if (!window.confirm(`Delete driver "${driver.name}" permanently? Their PIN will stop working immediately.`)) return;
    setDriversBusy(true);
    startTransition(async () => {
      const res = await deleteDriverAction(driver.id);
      if (applyDriverResult(res)) {
        setDriversToast(`✓ ${driver.name} deleted`);
        window.setTimeout(() => setDriversToast(""), 3200);
        if (editingDriver?.id === driver.id) resetDriverForm();
        router.refresh();
      }
      setDriversBusy(false);
    });
  }

  function handleGeneratePin() {
    setDriversError("");
    startTransition(async () => {
      const res = await generateDriverPinAction();
      setDriverForm((current) => ({ ...current, pin: res.pin }));
    });
  }

  function resendNotice(orderId: number) {
    setNotifyBusy(orderId);
    startTransition(async () => {
      const result = await resendCustomerNotification(orderId);
      setLedger((current) => ({
        ...current,
        [orderId]: {
          ...current[orderId],
          customerNotifiedStatus: result.status,
          customerNotifiedAt: result.sentAt || current[orderId]?.customerNotifiedAt || "",
          customerNotifyError: result.error || "",
        },
      }));
      router.refresh();
      setNotifyBusy(null);
    });
  }

  async function handleSaveCourierPin() {
    const res = await updateCourierPortalPinAction(pinDraft);
    if (res.ok) {
      setCourierPin(res.pin);
      setEditingPin(false);
      setPinToast("✓ Courier PIN saved");
      window.setTimeout(() => setPinToast(""), 2500);
    } else if (res.error) {
      setPinToast(res.error);
      window.setTimeout(() => setPinToast(""), 3000);
    }
  }

  function whatsappHref(order: OrderView) {
    const digits = whatsappNumber(order.phone || order.address);
    if (!digits) return "";
    const wb = order.waybill || fallbackWaybill(order.id, order.createdAt);
    const otpLine =
      order.deliveryOtp && /^\d{4}$/.test(order.deliveryOtp)
        ? ` Secret Delivery OTP (give to courier upon receipt): ${order.deliveryOtp}.`
        : "";
    const dispatch = ` Waybill: ${wb} via ${order.courier || "Glova Express"}.${otpLine}`;
    const text = `Hello ${order.name}, your Glova order #${order.id} is now: ${statusLabel(order.status)}. Total: ${money(order.total)}.${dispatch}\nمرحباً ${order.name}، حالة طلبك #${order.id}: ${STATUS_AR[order.status]} · بوليصة الشحن: ${wb}${order.deliveryOtp && /^\d{4}$/.test(order.deliveryOtp) ? ` · رمز الاستلام السري: ${order.deliveryOtp}` : ""}`;
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  }

  /**
   * STRICT SECURITY RULE: Prints Glova Waybill (G-...) + scannable Code-39 Barcode & QR Code ONLY.
   * NEVER prints the secret 4-digit Customer Delivery OTP on the outer box label!
   */
  function printBoxLabel(order: OrderView) {
    if (strictPrintLock && !verified(order)) return;
    const waybill = order.waybill || fallbackWaybill(order.id, order.createdAt);
    const pieces = order.items.reduce((sum, line) => sum + line.qty, 0);
    const address = escapeHtml(addressOnly(order.address));
    const paymentBanner =
      order.payment === "card"
        ? "PAID BY CARD"
        : `COLLECT COD CASH: ${money(order.total)}`;
    const body = `<main class="label">
      <header><div><b>Glova Cosmetics</b><small style="display:block;font-size:7pt;color:#555">Glova Swiss General Trading L.L.C · Dubai, UAE</small></div><span class="wb-pill">${escapeHtml(waybill)}</span></header>
      <div class="rule"></div>
      <section class="meta"><strong>ORDER #${order.id}</strong><span>${date(order.createdAt)}</span></section>
      <section class="pay-box ${order.payment === "cod" ? "cod" : "card"}">${escapeHtml(paymentBanner)}</section>
      <section class="recipient"><small>DELIVER TO</small><h2>${escapeHtml(order.name)}</h2><p><b>Tel:</b> ${escapeHtml(order.phone || "—")}</p><p>${address}</p></section>
      <section class="shipping"><p><b>Waybill:</b> ${escapeHtml(waybill)}</p><p><b>Courier:</b> ${escapeHtml(order.courier || "Glova Express")}${order.awb && order.awb !== waybill ? ` · Ref: ${escapeHtml(order.awb)}` : ""}</p><p><b>Total pieces:</b> ${pieces} pcs</p></section>
      <section class="codes"><div class="bar-wrap">${barcodeSvg(waybill, 52)}<p>${escapeHtml(waybill)}</p></div><div class="qr-wrap">${qrCodeSvg(waybill, 66)}</div></section>
    </main>`;
    const styles = `@page{size:100mm 150mm;margin:3mm}*{box-sizing:border-box}body{margin:0;width:94mm;height:144mm;overflow:hidden;page-break-inside:avoid;font-family:Arial,sans-serif;color:#111;font-size:9pt}.label{width:94mm;height:144mm;overflow:hidden;page-break-inside:avoid;display:flex;flex-direction:column}header{display:flex;justify-content:space-between;align-items:flex-start;font-size:11pt}.wb-pill{font-family:monospace;font-weight:bold;font-size:9pt;border:1.5px solid #111;padding:1mm 2mm;border-radius:3px}.rule{border-bottom:2px solid #111;margin:1.5mm 0}.meta{display:flex;justify-content:space-between;font-size:9.5pt}.pay-box{margin-top:2mm;padding:1.8mm 2.5mm;font-weight:bold;font-size:9.5pt;text-align:center;border:1.5px solid #111;border-radius:3px}.pay-box.cod{background:#111;color:#fff}.recipient{margin-top:2.5mm}.recipient small{font-size:7pt;letter-spacing:.5px}.recipient h2{margin:1mm 0;font-size:13pt}.recipient p{margin:0.8mm 0;line-height:1.28}.shipping{margin-top:2.5mm;padding-top:2mm;border-top:1px solid #777}.shipping p{margin:0.8mm 0;font-size:8.5pt}.codes{margin-top:auto;padding-top:2mm;border-top:1.5px solid #111;display:flex;align-items:center;gap:2.5mm;page-break-inside:avoid}.bar-wrap{flex:1;min-width:0;text-align:center}.bar-wrap svg{width:100%!important;height:13.5mm!important}.bar-wrap p{margin:1mm 0 0;font-family:monospace;font-weight:bold;font-size:9pt;letter-spacing:.5px}.qr-wrap{flex-shrink:0}`;
    printWindow(`Waybill Label ${waybill}`, styles, body);
  }

  /**
   * Prints the UAE VAT Tax Invoice with the official Glova Waybill (G-...) + Barcode & QR Code.
   * Secret 4-digit Customer OTP is strictly excluded from printed paperwork.
   */
  function printInvoice(order: OrderView) {
    if (!verified(order)) return;
    const waybill = order.waybill || fallbackWaybill(order.id, order.createdAt);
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
    const rows = order.items
      .map((line, index) => {
        const gross = line.price * line.qty;
        const lineEx = gross / 1.05;
        return `<tr><td>${index + 1}</td><td>${escapeHtml(`${line.brand} ${line.name}`)}<small>${escapeHtml(line.size || `SKU-${line.id}`)}</small></td><td>${line.qty}</td><td>${money(line.price / 1.05)}</td><td>${money(gross - lineEx)}</td><td>${money(gross)}</td></tr>`;
      })
      .join("");
    const body = `<header class="head"><div><h1>Glova Cosmetics</h1><p>Glova Swiss General Trading L.L.C<br>Business Bay, Dubai, UAE${trn ? `<br>TRN: ${escapeHtml(trn)}` : ""}</p></div><div class="invoice-title"><h2>UAE TAX INVOICE</h2><p><b>Invoice #INV-${order.id}</b><br><b>Glova Waybill: ${escapeHtml(waybill)}</b><br>Order #${order.id} · Date: ${date(order.createdAt)}<br>Payment: ${order.payment === "card" ? "PAID BY CARD" : `COD (${money(order.total)})`}</p></div></header><section class="wb-strip"><div style="flex:1;max-width:280px">${barcodeSvg(waybill, 44)}<div style="font-family:monospace;font-size:10px;font-weight:bold;text-align:center;margin-top:3px">WAYBILL: ${escapeHtml(waybill)}</div></div>${qrCodeSvg(waybill, 60)}</section><section class="parties"><div><h3>BILL TO</h3><p><b>${escapeHtml(order.name)}</b><br>${escapeHtml(order.phone || "—")}<br>${escapeHtml(order.email)}</p></div><div><h3>SHIP TO</h3><p>${address}</p></div></section><table><thead><tr><th>#</th><th>Product Description & Size</th><th>Qty</th><th>Unit Price<br>(Excl. VAT)</th><th>VAT (5%)</th><th>Line Total<br>(Incl. VAT AED)</th></tr></thead><tbody>${rows}</tbody></table><section class="summary"><table><tr><td>Subtotal (Excl. VAT)</td><td>${money(subtotalEx)}</td></tr><tr><td>Shipping / Delivery Fee</td><td>${money(shippingEx)}</td></tr>${discount > 0 ? `<tr><td>Promo Discount ${escapeHtml(order.promo)}</td><td>−${money(discountEx)}</td></tr>` : ""}<tr><td>UAE VAT (5%)</td><td>${money(vat)}</td></tr><tr class="grand"><td>Grand Total (AED)</td><td>${money(order.total)}</td></tr></table></section><footer>Thank you for choosing Glova Cosmetics.<br>This is a computer-generated UAE VAT tax invoice. Prices above are shown in AED and include VAT where indicated.</footer>`;
    const styles = `@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#2e1520;font-size:10pt}h1{font-family:Georgia,serif;font-style:italic;color:#9a5d52;margin:0;font-size:30px}p{margin:4px 0;line-height:1.5}.head{display:flex;justify-content:space-between;border-bottom:2px solid #9a5d52;padding-bottom:14px}.invoice-title{text-align:right}.invoice-title h2{margin:0 0 4px;font-size:18px;letter-spacing:1px}.wb-strip{display:flex;align-items:center;justify-content:space-between;gap:16px;margin:14px 0;padding:8px 12px;border:1px solid #dfc1b5;border-radius:8px;background:#fff}.parties{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin:16px 0}.parties>div{padding:12px;background:#fdf0eb;border:1px solid #dfc1b5;border-radius:8px}.parties h3{margin:0 0 8px;color:#9a5d52;font-size:10px;letter-spacing:1px}table{width:100%;border-collapse:collapse}th,td{padding:8px;border-bottom:1px solid #dfc1b5;text-align:left;vertical-align:top}th{background:#f7f1ee;color:#9a5d52;font-size:9px;text-transform:uppercase}td small{display:block;color:#6b5a56;margin-top:3px}tr{page-break-inside:avoid}.summary{display:flex;justify-content:flex-end;margin-top:18px}.summary table{width:78mm}.summary td{padding:7px}.summary td:last-child{text-align:right}.grand td{font-size:14px;font-weight:bold;border-top:2px solid #2e1520;border-bottom:2px solid #2e1520}footer{margin-top:28px;padding-top:12px;border-top:1px solid #dfc1b5;text-align:center;color:#6b5a56;font-size:9px;line-height:1.6}`;
    printWindow(`UAE Tax Invoice INV-${order.id} (${waybill})`, styles, body);
  }

  const csv = [
    ["Order", "Waybill", "Date", "Customer", "Email", "Phone", "Payment", "Status", "Delivered By Driver", "COD Settled", "Courier", "AWB", "Total AED"],
    ...shown.map((order) => [
      order.id,
      order.waybill || fallbackWaybill(order.id, order.createdAt),
      date(order.createdAt),
      order.name,
      order.email,
      order.phone,
      order.payment,
      order.status,
      order.status === "delivered" ? driverDisplayName(order) || "—" : "",
      order.payment === "card" ? "N/A (Card)" : order.codSettled ? "Settled" : "Unsettled",
      order.courier || "",
      order.awb || "",
      (order.total / 100).toFixed(2),
    ]),
  ];

  function renderCodSettlementControl(order: OrderView & { codSettled: boolean; codSettledAt: string; codSettledBy: string }) {
    if (order.status !== "delivered" || order.payment !== "cod") return null;
    if (!order.codSettled) {
      return (
        <div className="mt-1.5 space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-1.5">
          <span className="block text-[10px] font-bold text-amber-900">
            ⚠ Unsettled Cash (Held by Courier)
          </span>
          <button
            type="button"
            disabled={settlingBusy === order.id}
            onClick={() => handleSettleCod(order.id)}
            className="w-full rounded-md bg-[#1d5634] px-2 py-1 text-[10px] font-semibold text-white shadow-2xs transition hover:bg-emerald-800 disabled:opacity-50"
          >
            {settlingBusy === order.id ? "Settling…" : "✓ Settle / Cash Received"}
          </button>
        </div>
      );
    }
    return (
      <span
        title={order.codSettledAt ? `Settled at ${order.codSettledAt}${order.codSettledBy ? ` by ${order.codSettledBy}` : ""}` : "COD Cash Settled"}
        className="mt-1 inline-block rounded-full border border-[#a9d5b7] bg-[#dcefe2] px-2 py-0.5 text-[9.5px] font-semibold text-[#1d5634]"
      >
        ✓ COD Cash Settled{order.codSettledAt ? ` · ${order.codSettledAt.slice(0, 10)}` : ""}
      </span>
    );
  }

  function driverDisplayName(order: OrderView): string {
    const roster = drivers.find((driver) => driver.id === order.deliveredByDriverId);
    return roster?.name || order.deliveredByDriverName || "";
  }

  /** Delivered-by badge so Finance knows exactly which courier/driver closed the order. */
  // ✓ Driver Verified Pickup — appears the moment the driver scans the G-... parcel at the warehouse.
  function renderPickupBadge(order: OrderView) {
    if (!order.driverPickedUpAt) return null;
    const when = new Date(order.driverPickedUpAt);
    const stamp = Number.isNaN(when.getTime())
      ? ""
      : when.toLocaleString("en-AE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
    return (
      <span
        title={`Parcel scanned at warehouse pickup${stamp ? ` · ${stamp}` : ""}${order.driverPickedUpBy ? ` · ${order.driverPickedUpBy}` : ""}`}
        className="inline-flex items-center gap-1 rounded-full border border-[#a9d5b7] bg-[#e9f6ee] px-2 py-0.5 text-[9.5px] font-bold text-[#1d5634]"
      >
        ✓ Driver Verified Pickup{stamp ? ` · ${stamp}` : ""}
      </span>
    );
  }

  function renderDriverBadge(order: OrderView) {
    const name = driverDisplayName(order);
    if (!name) return null;
    const suspended = order.deliveredByDriverId ? drivers.find((d) => d.id === order.deliveredByDriverId)?.status === "suspended" : false;
    return (
      <span
        title={`Delivered by driver: ${name}${suspended ? " (roster entry now suspended)" : ""}`}
        className="inline-flex max-w-full items-center gap-1 rounded-full border border-[#dce8ef] bg-[#dce8ef]/80 px-2 py-0.5 text-[9.5px] font-bold text-[#1f4356]"
      >
        🚚 Driver: <span className="truncate">{name}</span>
        {suspended && <span className="font-normal text-[#8a2f25]">· suspended</span>}
      </span>
    );
  }

  function renderDeliveryProofBlock(order: OrderView) {
    return (
      <div className="mt-1.5 space-y-1 text-[10px]">
        {order.deliveryMethod === "otp" && order.status === "delivered" && (
          <span className="inline-block rounded-full bg-[#dcefe2] px-2 py-0.5 font-semibold text-[#1d5634]">
            ✓ OTP Verified Delivery
          </span>
        )}
        {order.deliveryMethod === "leave_at_door" && (
          <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-1.5 text-[10px] text-sky-900">
            <span className="block font-semibold">📸 Left at Door / Security</span>
            <div className="mt-1 flex items-center gap-2">
              {order.podPhoto && (
                <button
                  type="button"
                  onClick={() => setZoomImage(order.podPhoto!)}
                  className="h-9 w-9 shrink-0 overflow-hidden rounded border border-sky-300 bg-white"
                  title="Click to inspect full-size Proof-of-Delivery photo"
                >
                  <img src={order.podPhoto} alt="Doorstep POD" className="h-full w-full object-cover" />
                </button>
              )}
              <div className="min-w-0 leading-3.5">
                {order.podGps && (
                  <a
                    href={`https://maps.google.com/?q=${encodeURIComponent(order.podGps.split(" ")[0])}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate font-mono text-[9.5px] font-semibold text-sky-800 underline"
                  >
                    📍 {order.podGps}
                  </a>
                )}
                {order.podTimestamp && (
                  <span className="block text-[9px] text-slate-500">
                    {order.podTimestamp.replace("T", " ").slice(0, 16)}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
        {order.deliveryAttempts && order.deliveryAttempts.length > 0 && order.status !== "delivered" && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[9.5px] text-rose-900">
            <b>⚠ {order.deliveryAttempts.length} Failed Attempt(s):</b>{" "}
            {order.deliveryAttempts[order.deliveryAttempts.length - 1]?.note}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl italic text-[#9a5d52] sm:text-4xl">SAP WMS · Pick, Pack &amp; COD Ledger</h1>
          <p className="mt-1 text-xs text-[#6b5a56] sm:text-sm">
            Glova Waybills (`G-...`), secret customer OTP verification, isolated `/deliver` courier portal &amp; strict COD cash settlement.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/deliver"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#2e1520] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:opacity-90"
          >
            <span>🚚 Open Courier Portal (/deliver) ↗</span>
          </a>
          <ExportCsv filename="glova-orders.csv" rows={csv} label="Export CSV" />
        </div>
      </div>

      {/* Warehouse Dispatch Count & Mandatory Driver Pickup Scan Reconciliation Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#dfc1b5]/80 bg-white p-3 shadow-xs">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e8c987] bg-[#fbf3dd] px-3.5 py-1.5 text-xs font-bold text-[#5b4310]">
          📦 Ready for Dispatch (Packing): <span className="tabular-nums">{pickupStats.ready}</span> Parcels
        </span>
        <span className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3.5 py-1.5 text-xs font-bold text-sky-900">
          🚚 Dispatched / Out for Delivery: <span className="tabular-nums">{pickupStats.dispatched}</span> Parcels
          <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10.5px] font-semibold tabular-nums text-sky-900">
            (Driver Scanned: {pickupStats.scanned} / {pickupStats.dispatched})
          </span>
        </span>
        <span className="inline-flex min-w-32 flex-1 items-center">
          <span className="h-1.5 w-full max-w-56 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pickupPercent}>
            <span className="block h-full rounded-full bg-[#1d5634] transition-all" style={{ width: `${pickupPercent}%` }} />
          </span>
        </span>
        {pickupStats.dispatched === 0 ? (
          <span className="text-[11px] font-semibold text-[#6b5a56]">No parcels handed over yet.</span>
        ) : pickupStats.matched ? (
          <span className="rounded-full border border-[#a9d5b7] bg-[#e9f6ee] px-2.5 py-1 text-[11px] font-bold text-[#1d5634]">
            ✓ All {pickupStats.dispatched} {pickupStats.dispatched === 1 ? "parcel" : "parcels"} matched &amp; scanned at pickup
          </span>
        ) : (
          <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-900">
            ⚠ {pickupStats.dispatched - pickupStats.scanned} awaiting driver pickup scan
          </span>
        )}
      </div>

      {/* Top COD Cash Liability Settlement Alert Bar + Courier PIN Control */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#dfc1b5]/80 bg-white p-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlyUnsettledCod((prev) => !prev)}
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
              unsettledCodOrders.length > 0
                ? onlyUnsettledCod
                  ? "border-amber-900 bg-amber-900 text-white shadow-xs"
                  : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                : "border-[#a9d5b7] bg-[#e9f6ee] text-[#1d5634]"
            }`}
          >
            <span>
              Unsettled Courier COD Cash: AED {(unsettledCodTotalFils / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ({unsettledCodOrders.length} {unsettledCodOrders.length === 1 ? "order" : "orders"})
            </span>
            {unsettledCodOrders.length > 0 && (
              <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                {onlyUnsettledCod ? "Showing Unsettled ×" : "Filter"}
              </span>
            )}
          </button>

          {/* Per-driver cash liability breakdown (who is holding how much COD cash) */}
          <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wide text-[#6b5a56]">
            Cash by driver
          </span>
          {unsettledByDriver.length === 0 ? (
            <span className="rounded-full border border-[#a9d5b7] bg-[#e9f6ee] px-2.5 py-1 text-[11px] font-semibold text-[#1d5634]">
              ✓ No driver is holding cash
            </span>
          ) : (
            unsettledByDriver.map((bucket) => (
              <span
                key={bucket.key}
                className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900"
              >
                <span className="max-w-44 truncate" title={`${bucket.name} · ${bucket.count} order(s)`}>
                  {bucket.name}: {money(bucket.totalFils)}
                  <span className="ms-1 font-normal text-amber-700">({bucket.count})</span>
                </span>
                <button
                  type="button"
                  disabled={settleDriverBusy === bucket.key}
                  onClick={() => handleSettleDriverCash(bucket.key)}
                  title={`Mark all ${bucket.count} delivered COD order(s) as cash-received from ${bucket.name}`}
                  className="rounded-full bg-[#1d5634] px-2 py-0.5 text-[10px] font-bold text-white transition hover:bg-emerald-800 disabled:opacity-50"
                >
                  {settleDriverBusy === bucket.key ? "…" : "Settle Driver Cash"}
                </button>
              </span>
            ))
          )}
        </div>

        {/* Courier Portal PIN Management */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              setDriversOpen(true);
              setDriversToast("");
              openAddDriver();
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#9a5d52] bg-[#fdf0eb] px-3 py-1.5 text-[11px] font-bold text-[#9a5d52] transition hover:bg-[#f4e2db]"
          >
            🚚 Drivers ({drivers.length})
          </button>
          {driversToast && <span className="text-[11px] font-semibold text-[#1d5634]">{driversToast}</span>}
          <span className="text-[#6b5a56]">
            Courier Portal PIN:{" "}
            <code className="rounded bg-[#f7f1ee] px-2 py-0.5 font-mono font-bold text-[#2e1520]">
              {courierPin || "2026"}
            </code>
          </span>
          {!courierPinFromEnv && !editingPin && (
            <button
              type="button"
              onClick={() => {
                setPinDraft(courierPin || "2026");
                setEditingPin(true);
              }}
              className="text-[11px] font-medium text-[#9a5d52] underline underline-offset-4"
            >
              Change PIN
            </button>
          )}
          {editingPin && (
            <div className="flex items-center gap-1.5">
              <input
                value={pinDraft}
                onChange={(e) => setPinDraft(e.target.value)}
                placeholder="4+ digit PIN"
                className={`${input} w-24 font-mono`}
              />
              <button
                type="button"
                onClick={() => void handleSaveCourierPin()}
                className="rounded-full bg-[#2e1520] px-2.5 py-1 text-[11px] font-semibold text-white"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setEditingPin(false)}
                className="text-[11px] text-[#6b5a56]"
              >
                Cancel
              </button>
            </div>
          )}
          {pinToast && <span className="text-[11px] font-semibold text-[#1d5634]">{pinToast}</span>}
        </div>
      </div>

      {/* Stacked 2-column filter grid on mobile · Horizontal bar on md+ */}
      <div className={`${panel} grid grid-cols-2 gap-2 p-3 md:flex md:flex-wrap`}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search order #, G-waybill, customer, phone…"
          className={`${input} col-span-2 py-2 md:min-w-52 md:flex-1 md:py-1`}
        />
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${input} py-2 md:py-1`}>
          <option value="all">All statuses</option>
          {statuses.map((item) => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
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
          const notice = ledger[order.id];
          const netProfit = order.items.reduce((sum, item) => sum + (item.price - (costs[item.id] ?? 0)) * item.qty, 0);
          return (
            <article key={order.id} className="space-y-3 rounded-xl border border-[#dfc1b5]/70 bg-white p-3.5 shadow-xs">
              {/* Top Header */}
              <div className="flex items-start justify-between gap-2 border-b border-[#f1e4df] pb-2.5">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold text-[#2e1520]">Order #{order.id}</span>
                    <span className="rounded bg-[#f7f1ee] px-2 py-0.5 font-mono text-[11px] font-bold text-[#2e1520]">
                      {order.waybill}
                    </span>
                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.tone}`}>
                      {badge.label}
                    </span>
                    {renderDriverBadge(order)}
                    {renderPickupBadge(order)}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#6b5a56]">
                    <span>{date(order.createdAt)} · {order.payment === "card" ? "Card / Paid" : "COD"}</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (order.deliveryOtp && order.deliveryOtp !== "—") {
                          setCopiedOtpId(order.id);
                          void copyText(order.deliveryOtp);
                        }
                      }}
                      title="Secret 4-digit Customer OTP (never printed on outer box label — tap to copy)"
                      className="inline-flex items-center gap-1 rounded-full border border-[#9a5d52]/40 bg-[#fdf0eb] px-2 py-0.5 font-mono text-[10.5px] font-bold text-[#9a5d52]"
                    >
                      <span>OTP: {order.deliveryOtp}</span>
                      {copiedOtpId === order.id && <span className="text-[#1d5634]">✓</span>}
                    </button>
                    {order.status === "delivered" && order.items.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void copyReviewLink(order)}
                        title="Copy the 1-click verified review link (opens the product page pre-verified for this order)"
                        className="inline-flex items-center gap-1 rounded-full border border-[#2f6b4a]/40 bg-[#e9f6ee] px-2 py-0.5 text-[10.5px] font-semibold text-[#1d5634] transition hover:bg-[#2f6b4a] hover:text-white"
                      >
                        ⭐ Copy Review Link {copiedReviewId === order.id && <span>✓</span>}
                      </button>
                    )}
                  </div>
                </div>
                <div className="text-end">
                  <strong className="block tabular-nums text-sm font-bold text-[#2e1520]">{money(order.total)}</strong>
                  {order.promo && <span className="block text-[11px] font-medium text-[#9a5d52]">{order.promo}</span>}
                  {!isGuest && canViewProfit && <span className="block tabular-nums text-[11px] font-medium text-[#1d5634]">Net {money(netProfit)}</span>}
                </div>
              </div>

              {/* Customer Info */}
              <div className="rounded-xl bg-[#fdfaf8] p-2.5 text-xs leading-5">
                <p className="font-semibold text-[#2e1520]">{order.name}</p>
                <p className="text-[#6b5a56]">{order.phone || "—"} {order.email ? `· ${order.email}` : ""}</p>
                <p className="mt-0.5 break-words text-[#6b5a56]">{addressOnly(order.address)}</p>
              </div>

              {/* COD Settlement & POD Proof Block */}
              {renderCodSettlementControl(order)}
              {renderDeliveryProofBlock(order)}

              {/* Line Items */}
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

              {/* Courier & Waybill Form */}
              <form action={setShipment} className="grid grid-cols-2 gap-2 rounded-xl border border-[#f1e4df] bg-[#fdfaf8] p-2.5">
                <input type="hidden" name="id" value={order.id} />
                <select name="courier" defaultValue={order.courier || "In-House Dubai Driver"} className={`${input} col-span-2 py-2 text-xs sm:col-span-1`}>
                  <optgroup label="Glova In-House Drivers">
                    {activeDrivers.map((driver) => (
                      <option key={driver.id} value={driver.name}>
                        {driver.name}{driver.vehicle ? ` — ${driver.vehicle}` : ""}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Courier Partners">
                  {COURIER_PARTNERS.map((courier) => (
                    <option key={courier}>{courier}</option>
                  ))}
                  </optgroup>
                </select>
                <input name="awb" defaultValue={order.awb || order.waybill} placeholder="Waybill / AWB" className={`${input} col-span-1 py-2 font-mono text-xs`} />
                <button className="col-span-1 rounded-lg bg-[#2e1520] px-3 py-2 text-xs font-medium text-white">
                  Save &amp; Dispatch
                </button>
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
                      href={`https://mail.zoho.com/zm/#mail/compose?to=${encodeURIComponent(order.email.trim())}&subject=${encodeURIComponent(`Glova Cosmetics order #${order.id} (${order.waybill})`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={copyEmail(order.id, order.email.trim())}
                      className="inline-flex items-center rounded-full border border-[#9a5d52] px-3 py-1.5 text-xs font-medium text-[#9a5d52]"
                    >
                      Email
                    </a>
                  )}
                  {copied === order.id && <span className="text-[11px] font-medium text-[#1d5634]">Copied</span>}
                  {order.status !== "out" && order.status !== "delivered" && order.status !== "cancelled" && (
                    <button
                      type="button"
                      disabled={dispatchBusy === order.id}
                      onClick={() => handleDispatchOut(order)}
                      className="inline-flex items-center rounded-full border border-[#1f4356] bg-[#dce8ef] px-3 py-1.5 text-xs font-semibold text-[#1f4356]"
                    >
                      {dispatchBusy === order.id ? "Sending…" : "Out for Delivery"}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!unlocked || statusBusy === order.id}
                    onClick={() => advanceOrder(order)}
                    className={`ms-auto inline-flex items-center rounded-full px-4 py-1.5 text-xs font-semibold ${
                      unlocked ? "bg-[#2e1520] text-white" : "cursor-not-allowed border border-[#dfc1b5] text-[#9a8a85]"
                    }`}
                  >
                    {statusBusy === order.id ? "Saving…" : "Print / Waybill"}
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
                    ? "✓ Verified — ready to print invoice & G-waybill label"
                    : strictPrintLock
                      ? "Enter exact Packed Qty for all items to unlock print"
                      : "Print lock disabled"}
                </p>

                {notice?.customerNotifyError ? (
                  <p className="inline-block rounded-full bg-[#f3e7c9] px-2.5 py-1 text-[10px] font-medium text-[#5b4310]">
                    ⚠ Email not sent: {notice.customerNotifyError}
                  </p>
                ) : notice?.customerNotifiedAt ? (
                  <p className="inline-block rounded-full bg-[#dcefe2] px-2.5 py-1 text-[10px] font-semibold text-[#1d5634]">
                    ✓ Sent to Customer {new Date(notice.customerNotifiedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                  </p>
                ) : null}

                {(notice?.customerNotifiedAt || notice?.customerNotifyError) && (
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

      {/* Desktop Table (md: and up) */}
      <div className={`${panel} hidden w-full max-w-full overflow-x-auto md:block`}>
        <table className="w-full table-fixed text-left text-xs">
          <colgroup>
            <col className="w-[112px]" />
            <col className="w-[78px]" />
            <col className="w-[140px]" />
            <col className="w-[56px]" />
            <col className="w-[140px]" />
            <col className="w-[50px]" />
            <col className="w-[66px]" />
            <col className="w-[112px]" />
            <col className="w-[128px]" />
            <col className="w-[70px]" />
            <col className="w-[150px]" />
            <col className="w-[112px]" />
          </colgroup>
          <thead className="bg-[#f7f1ee] text-[10px] uppercase tracking-wider text-[#9a5d52]">
            <tr>
              {["ORDER & WAYBILL", "DATE", "CUSTOMER", "IMG", "PRODUCT TITLE", "ORDERED", "PACKED", "TOTAL & COD", "COURIER & WAYBILL", "NOTES", "ACTIONS", "STATUS & POD"].map((label) => (
                <th key={label} className="px-2 py-2.5 font-semibold">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={12} className="p-10 text-center text-[#6b5a56]">No orders match.</td></tr>}
            {shown.map((order) => {
              const notice = ledger[order.id];
              return order.items.map((line, itemIndex) => (
                <tr key={`${order.id}-${line.id}-${itemIndex}`} className="border-t border-[#f1e4df] align-top">
                  {itemIndex === 0 && (
                    <td rowSpan={order.items.length} className="px-2 py-2.5">
                      <span className="block font-bold text-[#2e1520]">#{order.id}</span>
                      <span className="mt-1 inline-block rounded bg-[#f7f1ee] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#2e1520]">
                        {order.waybill}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (order.deliveryOtp && order.deliveryOtp !== "—") {
                            setCopiedOtpId(order.id);
                            void copyText(order.deliveryOtp);
                          }
                        }}
                        title="Secret 4-digit Customer Delivery OTP (never printed on box label — click to copy)"
                        className="mt-1 block rounded border border-[#9a5d52]/40 bg-[#fdf0eb] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#9a5d52]"
                      >
                        OTP: {order.deliveryOtp} {copiedOtpId === order.id ? "✓" : ""}
                      </button>
                    </td>
                  )}
                  {itemIndex === 0 && <td rowSpan={order.items.length} className="px-2 py-2.5 text-[#6b5a56]">{date(order.createdAt)}</td>}
                  {itemIndex === 0 && (
                    <td rowSpan={order.items.length} className="px-2 py-2.5">
                      <p className="font-semibold">{order.name}</p>
                      <p className="mt-1 break-all text-[#6b5a56]">{order.email}</p>
                      <p className="mt-1">{order.phone || "—"}</p>
                      <p title={addressOnly(order.address)} className="mt-1 line-clamp-2 break-words leading-4 text-[#6b5a56]">{addressOnly(order.address)}</p>
                      {order.status === "delivered" && order.items.length > 0 && (
                        <button
                          type="button"
                          onClick={() => void copyReviewLink(order)}
                          title="Copy the 1-click verified review link (opens the product page pre-verified for this order)"
                          className="mt-1.5 inline-flex items-center gap-1 rounded border border-[#2f6b4a]/40 bg-[#e9f6ee] px-1.5 py-0.5 text-[10px] font-semibold text-[#1d5634] transition hover:bg-[#2f6b4a] hover:text-white"
                        >
                          ⭐ Copy Review Link {copiedReviewId === order.id && "✓"}
                        </button>
                      )}
                    </td>
                  )}
                  <td className="px-2 py-2.5">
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
                  <td className="px-2 py-2.5">
                    <p title={`${line.brand} ${line.name} · ${line.size}`} className="line-clamp-2 font-medium leading-4">{line.brand} {line.name}</p>
                    <p className="mt-1 text-[#6b5a56]">{line.size || `SKU-${line.id}`}</p>
                  </td>
                  <td className="px-2 py-2.5">
                    <span className="inline-flex min-w-6 justify-center rounded-full bg-[#f4e2db] px-1.5 py-0.5 font-semibold" aria-label={`Ordered quantity ${line.qty}`}>{line.qty}</span>
                  </td>
                  <td className="px-2 py-2.5">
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
                    <td rowSpan={order.items.length} className="px-2 py-2.5">
                      <p className="font-semibold tabular-nums">{money(order.total)}</p>
                      <p className="mt-0.5 text-[#6b5a56]">{order.payment === "card" ? "Card / Paid" : "COD"}</p>
                      {order.promo && <p className="mt-0.5 text-[#9a5d52]">{order.promo}</p>}
                      {!isGuest && canViewProfit && <p className="mt-0.5 tabular-nums text-[#1d5634]">Net {money(order.items.reduce((sum, item) => sum + (item.price - (costs[item.id] ?? 0)) * item.qty, 0))}</p>}
                      {renderCodSettlementControl(order)}
                    </td>
                  )}
                  {itemIndex === 0 && (
                    <td rowSpan={order.items.length} className="px-2 py-2.5">
                      <form action={setShipment} className="space-y-1">
                        <input type="hidden" name="id" value={order.id} />
                        <select name="courier" defaultValue={order.courier || "In-House Dubai Driver"} className={`${input} w-32 py-1 text-[10px]`}>
                          <optgroup label="Glova In-House Drivers">
                            {activeDrivers.map((driver) => (
                              <option key={driver.id} value={driver.name}>
                                {driver.name}{driver.vehicle ? ` — ${driver.vehicle}` : ""}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="Courier Partners">
                          {COURIER_PARTNERS.map((courier) => (
                            <option key={courier}>{courier}</option>
                          ))}
                          </optgroup>
                        </select>
                        <input name="awb" defaultValue={order.awb || order.waybill} placeholder="Waybill / AWB" dir="ltr" className={`${input} w-32 py-1 font-mono text-[10px]`} />
                        <div className="flex items-center gap-1">
                          <button className="rounded-full bg-[#2e1520] px-2.5 py-1 text-[10px] text-white">Save</button>
                          {order.status !== "out" && order.status !== "delivered" && order.status !== "cancelled" && (
                            <button
                              type="button"
                              disabled={dispatchBusy === order.id}
                              onClick={() => handleDispatchOut(order)}
                              className="rounded-full border border-[#1f4356] bg-[#dce8ef] px-2 py-1 text-[9.5px] font-semibold text-[#1f4356]"
                            >
                              {dispatchBusy === order.id ? "…" : "Out ↗"}
                            </button>
                          )}
                        </div>
                      </form>
                    </td>
                  )}
                  {itemIndex === 0 && (
                    <td rowSpan={order.items.length} className="px-2 py-2.5">
                      <button type="button" onClick={() => setNotesFor(notesFor === order.id ? null : order.id)} className="text-[#9a5d52] underline">
                        Notes ({order.notes.length})
                      </button>
                      {notesFor === order.id && (
                        <div className="mt-2 space-y-2">
                          {order.notes.map((note, index) => (
                            <p key={index} className="rounded bg-[#f7f1ee] p-2 leading-4">{note.text}</p>
                          ))}
                          <form action={addOrderNote} className="space-y-1">
                            <input type="hidden" name="id" value={order.id} />
                            <input name="text" required maxLength={500} placeholder="Dispatch note" className={`${input} w-28 py-1 text-[10px]`} />
                            <button className="rounded-full bg-[#2e1520] px-3 py-1 text-[10px] text-white">Add</button>
                          </form>
                        </div>
                      )}
                    </td>
                  )}
                  {itemIndex === 0 && (
                    <td rowSpan={order.items.length} className="px-2 py-2.5">
                      <div className="flex max-w-[150px] flex-wrap items-center gap-1">
                        {whatsappHref(order) ? (
                          <a href={whatsappHref(order)} target="_blank" rel="noopener noreferrer" onClick={(event) => event.stopPropagation()} className="inline-flex rounded-full border border-[#2f6b4a] px-2 py-1 text-[#2f6b4a]">WA</a>
                        ) : (
                          <span title="No phone on this order" className="inline-flex px-2 py-1 text-[#9a8a85]">WA</span>
                        )}
                        {order.email.trim() && (
                          <a href={`https://mail.zoho.com/zm/#mail/compose?to=${encodeURIComponent(order.email.trim())}&subject=${encodeURIComponent(`Glova Cosmetics order #${order.id} (${order.waybill})`)}`} target="_blank" rel="noopener noreferrer" onClick={copyEmail(order.id, order.email.trim())} className="inline-flex rounded-full border border-[#9a5d52] px-2 py-1 text-[#9a5d52]">Email</a>
                        )}
                        {copied === order.id && <span className="inline-flex text-[9px] text-[#1d5634]">Copied</span>}
                        <button
                          type="button"
                          disabled={!canPrint(order) || statusBusy === order.id}
                          onClick={() => advanceOrder(order)}
                          className={`inline-flex rounded-full px-2 py-1 text-[10px] font-medium ${canPrint(order) ? "bg-[#2e1520] text-white" : "cursor-not-allowed border border-[#dfc1b5] text-[#9a8a85]"}`}
                        >
                          {statusBusy === order.id ? "Saving…" : "Print / Waybill"}
                        </button>
                        {canDelete && (
                          <a href={`/admin?tab=orders&delete=${order.id}`} onClick={(event) => { if (!window.confirm(`Delete order #${order.id} permanently?`)) event.preventDefault(); }} className="inline-flex rounded-full px-2 py-1 text-[#b2453a] underline">Delete</a>
                        )}
                      </div>
                      <div className="mt-1 space-y-1">
                        <p title="Enter exact Packed Qty for all items to unlock print / أدخل الكمية المطابقة لتفعيل الطباعة" className={`text-[9px] leading-3 ${verified(order) ? "font-semibold text-[#1d5634]" : "text-[#8a5a50]"}`}>
                          {verified(order) ? "✓ Verified" : strictPrintLock ? "Enter exact Packed Qty for all items to unlock print" : "Print lock disabled"}
                        </p>
                        {notice?.customerNotifyError ? (
                          <p className="inline-block rounded-full bg-[#f3e7c9] px-2 py-1 text-[9px] font-medium text-[#5b4310]" title={notice.customerNotifyError}>⚠ Email not sent</p>
                        ) : notice?.customerNotifiedAt ? (
                          <p className="inline-block rounded-full bg-[#dcefe2] px-2 py-1 text-[9px] font-semibold text-[#1d5634]">✓ Sent to Customer {new Date(notice.customerNotifiedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</p>
                        ) : null}
                        {(notice?.customerNotifiedAt || notice?.customerNotifyError) && (
                          <button type="button" disabled={notifyBusy === order.id} onClick={() => resendNotice(order.id)} className="block text-[9px] text-[#9a5d52] underline disabled:opacity-50">
                            {notifyBusy === order.id ? "Sending…" : "Resend"}
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                  {itemIndex === 0 && (
                    <td rowSpan={order.items.length} className="px-2 py-2.5">
                      <span className={`inline-flex rounded-full px-2 py-1 text-[10px] font-semibold ${autoStatus(order).tone}`}>
                        {autoStatus(order).label}
                      </span>
                      {renderDriverBadge(order)}
                      {renderPickupBadge(order)}
                      {renderDeliveryProofBlock(order)}
                    </td>
                  )}
                </tr>
              ));
            })}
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
          <img src={zoomImage} alt="Full-size inspection" onClick={(event) => event.stopPropagation()} className="max-h-[90vh] max-w-[95vw] rounded-xl border border-[#dfc1b5] bg-white object-contain shadow-2xl" />
        </div>
      )}

      {invoice && (() => {
        const currentInv = enrichedOrders.find((o) => o.id === invoice.id) ?? invoice;
        const wb = currentInv.waybill || fallbackWaybill(currentInv.id, currentInv.createdAt);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2e1520]/60 p-3 sm:p-4" onClick={() => setInvoice(null)}>
            <section
              role="dialog"
              aria-modal="true"
              aria-label={`Invoice and waybill slip ${currentInv.id}`}
              className="max-h-[90vh] w-[95vw] max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-2xl italic text-[#9a5d52]">
                    Invoice &amp; Glova Waybill · #{currentInv.id}
                  </h2>
                  <p className="mt-1 text-xs font-medium text-[#1d5634]">
                    ✓ Verified — Waybill <code className="font-mono font-bold">{wb}</code> ready to print (Customer OTP is kept secret off outer box labels).
                  </p>
                </div>
                <button type="button" onClick={() => setInvoice(null)} className="h-9 w-9 shrink-0 rounded-full border border-[#dfc1b5] text-xl">×</button>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-[#fdf0eb] p-4 text-sm leading-6">
                  <b>{currentInv.name}</b><br />
                  {currentInv.email}<br />
                  {currentInv.phone}<br />
                  Total: <b>{money(currentInv.total)}</b> ({currentInv.payment === "card" ? "PAID BY CARD" : "COLLECT COD"})<br />
                  Courier: {currentInv.courier || "Glova Express"}<br />
                  Glova Waybill: <b className="font-mono">{wb}</b>
                </div>
                <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-[#2e1520] bg-white p-3 text-center">
                  <div className="flex w-full items-center justify-between gap-3">
                    <div className="min-w-0 flex-1" dangerouslySetInnerHTML={{ __html: barcodeSvg(wb, 52) }} />
                    <div className="shrink-0" dangerouslySetInnerHTML={{ __html: qrCodeSvg(wb, 68) }} />
                  </div>
                  <p className="font-mono text-xs font-bold tracking-wider text-[#2e1520]">{wb}</p>
                </div>
              </div>
              <div className="mt-4 space-y-1 text-xs">
                {currentInv.items.map((line) => (
                  <p key={line.id} className="flex justify-between gap-2 border-b border-[#f1e4df] py-2">
                    <span>{line.brand} {line.name} · {line.size}</span>
                    <b className="shrink-0">{line.qty} / {packedQty(currentInv.id, line.id)} verified</b>
                  </p>
                ))}
              </div>
              <div className="mt-5 flex flex-wrap gap-3">
                <button type="button" onClick={() => printInvoice(currentInv)} className="rounded-full bg-[#2e1520] px-5 py-2.5 text-xs font-semibold text-white">
                  Print Tax Invoice
                </button>
                <button type="button" onClick={() => printBoxLabel(currentInv)} className="rounded-full border border-[#9a5d52] px-5 py-2.5 text-xs font-semibold text-[#9a5d52] hover:bg-[#fdf0eb]">
                  Print Box Waybill Label ({wb})
                </button>
              </div>
            </section>
          </div>
        );
      })()}

      {/* Manage Drivers — unlimited in-house drivers, personal 4-digit PINs, 100% in-app control */}
      {driversOpen && (
        <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-[#2e1520]/60 p-3 sm:p-5" onClick={() => setDriversOpen(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Manage delivery drivers"
            className="my-2 w-[96vw] max-w-3xl rounded-2xl bg-white p-4 shadow-2xl sm:p-6"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#f1e4df] pb-3">
              <div>
                <h2 className="font-serif text-2xl italic text-[#9a5d52]">Delivery Drivers ({drivers.length})</h2>
                <p className="mt-1 text-xs text-[#6b5a56]">
                  Add, edit, suspend or delete unlimited drivers. Each driver unlocks <code className="font-mono font-bold">/deliver</code> with
                  their own personal 4-digit PIN — no environment variables needed. COD cash is tracked per driver.
                </p>
              </div>
              <button type="button" onClick={() => setDriversOpen(false)} className="h-9 w-9 shrink-0 rounded-full border border-[#dfc1b5] text-xl" aria-label="Close drivers">×</button>
            </div>

            {/* Add / edit form */}
            <div className="mt-4 rounded-xl border border-[#dfc1b5]/70 bg-[#fdfaf8] p-3">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#9a5d52]">
                {editingDriver ? `Edit Driver · ${editingDriver.name}` : "Add New Driver"}
              </h3>
              <div className="mt-2.5 grid grid-cols-2 gap-2 md:grid-cols-4">
                <label className="col-span-2 space-y-1 md:col-span-2">
                  <span className="block text-[10.5px] font-semibold text-[#6b5a56]">Full Name *</span>
                  <input
                    value={driverForm.name}
                    onChange={(e) => setDriverForm((c) => ({ ...c, name: e.target.value }))}
                    placeholder="e.g. Ahmed Rashid"
                    className={`${input} w-full py-1.5`}
                  />
                </label>
                <label className="col-span-2 space-y-1 md:col-span-2">
                  <span className="block text-[10.5px] font-semibold text-[#6b5a56]">Phone Number</span>
                  <input
                    value={driverForm.phone}
                    onChange={(e) => setDriverForm((c) => ({ ...c, phone: e.target.value }))}
                    placeholder="+971 50 123 4567"
                    className={`${input} w-full py-1.5`}
                  />
                </label>
                <label className="col-span-2 space-y-1 md:col-span-2">
                  <span className="block text-[10.5px] font-semibold text-[#6b5a56]">Vehicle / Plate Info</span>
                  <input
                    value={driverForm.vehicle}
                    onChange={(e) => setDriverForm((c) => ({ ...c, vehicle: e.target.value }))}
                    placeholder="Toyota Hiace · DUB 1234 X"
                    className={`${input} w-full py-1.5`}
                  />
                </label>
                <label className="col-span-1 space-y-1">
                  <span className="block text-[10.5px] font-semibold text-[#6b5a56]">Personal 4-Digit PIN *</span>
                  <input
                    value={driverForm.pin}
                    onChange={(e) => setDriverForm((c) => ({ ...c, pin: e.target.value.replace(/\D/g, "").slice(0, 4) }))}
                    inputMode="numeric"
                    placeholder="0000"
                    className={`${input} w-full py-1.5 font-mono tracking-[0.3em]`}
                  />
                </label>
                <div className="col-span-1 space-y-1">
                  <span className="block text-[10.5px] font-semibold text-[#6b5a56]">Status</span>
                  <div className="flex items-center gap-1">
                    <select
                      value={driverForm.status}
                      onChange={(e) => setDriverForm((c) => ({ ...c, status: e.target.value === "suspended" ? "suspended" : "active" }))}
                      className={`${input} flex-1 py-1.5`}
                    >
                      <option value="active">Active</option>
                      <option value="suspended">Suspended</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleGeneratePin}
                      className="rounded-full border border-[#9a5d52] bg-white px-2 py-1.5 text-[10px] font-bold text-[#9a5d52]"
                      title="Generate a random unused 4-digit PIN"
                    >
                      Generate PIN
                    </button>
                  </div>
                </div>
              </div>

              {driversError && (
                <p role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-800">
                  {driversError}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={driversBusy}
                  onClick={handleSaveDriver}
                  className="rounded-full bg-[#2e1520] px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {driversBusy ? "Saving…" : editingDriver ? "Save Changes" : "+ Add Driver"}
                </button>
                {editingDriver && (
                  <button type="button" onClick={resetDriverForm} className="rounded-full border border-[#dfc1b5] px-3 py-1.5 text-xs font-semibold text-[#6b5a56]">
                    Cancel edit
                  </button>
                )}
                <span className="text-[10.5px] text-[#6b5a56]">Suspended drivers cannot unlock /deliver until re-activated.</span>
              </div>
            </div>

            {/* Roster table */}
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-xs">
                <thead>
                  <tr className="bg-[#f7f1ee] text-[9.5px] uppercase tracking-wide text-[#9a5d52]">
                    <th className="px-2 py-2 text-start">Driver</th>
                    <th className="px-2 py-2 text-start">Phone</th>
                    <th className="px-2 py-2 text-start">Vehicle / Plate</th>
                    <th className="px-2 py-2 text-start">PIN</th>
                    <th className="px-2 py-2 text-start">Cash Held</th>
                    <th className="px-2 py-2 text-start">Status</th>
                    <th className="px-2 py-2 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {drivers.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-2 py-6 text-center text-[#6b5a56]">
                        No drivers yet. Add your first in-house driver above.
                      </td>
                    </tr>
                  )}
                  {drivers.map((driver) => {
                    const held = unsettledByDriver.find((bucket) => bucket.key === driver.id);
                    const driverOrders = enrichedOrders.filter((order) => order.deliveredByDriverId === driver.id && order.status === "delivered").length;
                    return (
                      <tr key={driver.id} className="border-b border-[#f1e4df]">
                        <td className="px-2 py-2">
                          <p className="font-semibold text-[#2e1520]">{driver.name}</p>
                          <p className="text-[10px] text-[#6b5a56]">{driverOrders} delivered</p>
                        </td>
                        <td className="px-2 py-2 text-[#6b5a56]">{driver.phone || "—"}</td>
                        <td className="px-2 py-2 text-[#6b5a56]">{driver.vehicle || "—"}</td>
                        <td className="px-2 py-2">
                          <code className="rounded bg-[#f7f1ee] px-2 py-0.5 font-mono font-bold text-[#2e1520]">{driver.pin}</code>
                        </td>
                        <td className="px-2 py-2">
                          {held ? (
                            <span className="font-bold text-amber-900">{money(held.totalFils)} <span className="font-normal">({held.count})</span></span>
                          ) : (
                            <span className="font-semibold text-[#1d5634]">—</span>
                          )}
                        </td>
                        <td className="px-2 py-2">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${driver.status === "active" ? "bg-[#dcefe2] text-[#1d5634]" : "bg-[#f3e7c9] text-[#5b4310]"}`}>
                            {driver.status === "active" ? "Active" : "Suspended"}
                          </span>
                        </td>
                        <td className="px-2 py-2">
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            <button type="button" onClick={() => openEditDriver(driver)} className="rounded-full border border-[#9a5d52] px-2 py-1 text-[10px] font-semibold text-[#9a5d52]">
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={driversBusy}
                              onClick={() => handleToggleDriver(driver)}
                              className="rounded-full border border-[#1f4356] bg-[#dce8ef] px-2 py-1 text-[10px] font-semibold text-[#1f4356] disabled:opacity-50"
                            >
                              {driver.status === "active" ? "Suspend" : "Activate"}
                            </button>
                            <button
                              type="button"
                              disabled={driversBusy}
                              onClick={() => handleDeleteDriver(driver)}
                              className="rounded-full border border-[#dfc1b5] px-2 py-1 text-[10px] font-semibold text-[#b2453a] disabled:opacity-50"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
