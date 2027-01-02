import { randomInt, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gte, isNotNull, sql } from "drizzle-orm";
import { warehouseUnits } from "@/lib/warehouse-utils";
import type { WarehouseBatch } from "@/lib/warehouse-utils";

export { warehouseUnits } from "@/lib/warehouse-utils";
export type { WarehouseBatch } from "@/lib/warehouse-utils";
import { db } from "@/db";
import { enquiries, orders, products, settings } from "@/db/schema";
import type { ProductReview, ReviewSummary } from "@/lib/review-types";
import { EMPTY_SALES_PROOF, MAX_BEST_SELLER_RANK, MIN_UNITS_FOR_BEST_SELLER, salesTier, type SalesProof } from "@/lib/merchandising";
export type { ProductReview, ReviewSummary } from "@/lib/review-types";
import { EMPTY_REVIEW_SUMMARY } from "@/lib/review-types";
export { EMPTY_REVIEW_SUMMARY } from "@/lib/review-types";

/**
 * CRM and ERP data (promo codes, order status and notes, lead stages and notes) is stored in
 * dedicated rows of the existing settings table as JSON, so no database migration is needed.
 */
const PROMOS_ROW = 3;
const ORDER_META_ROW = 4;
const LEAD_META_ROW = 5;
const COURIER_CONFIG_ROW = 43;
/** Driver roster lives in its own settings row, exactly like the other ERP JSON stores. */
const DRIVERS_ROW = 44;

/**
 * Verified-buyer product reviews live in their own settings row, exactly like promos, order meta,
 * lead stages, the driver roster and the warehouse store — so no database migration is needed and the
 * Guest preview role can be short-circuited by the same guard used everywhere else.
 */
const REVIEWS_ROW = 45;

export type Promo = { code: string; type: "percent" | "fixed"; value: number; minOrder: number; active: boolean; uses: number };
export type OrderStatus = "new" | "confirmed" | "packing" | "out" | "delivered" | "cancelled";
export type LeadStage = "new" | "contacted" | "quoted" | "won" | "lost" | "ignored";
export type Note = { text: string; at: string };
export type DeliveryAttempt = { at: string; note: string };
export type OrderMeta = {
  status: OrderStatus;
  payment: "card" | "cod";
  promo: string;
  notes: Note[];
  courier?: string;
  awb?: string;
  waybill?: string;
  deliveryOtp?: string;
  codSettled?: boolean;
  codSettledAt?: string;
  codSettledBy?: string;
  deliveredAt?: string;
  deliveryMethod?: "otp" | "leave_at_door";
  podPhoto?: string;
  podGps?: string;
  podTimestamp?: string;
  cashCollectedAt?: string;
  deliveryAttempts?: DeliveryAttempt[];
  customerNotifiedStatus?: string;
  customerNotifiedAt?: string;
  customerNotifyError?: string;
  /** Individual in-house driver who physically handed over the package (from /deliver personal PIN login). */
  deliveredByDriverId?: string;
  deliveredByDriverName?: string;
  /** Warehouse-to-driver parcel pickup reconciliation: when/where the driver physically scanned the G-... parcel at handover. */
  driverPickedUpAt?: string;
  driverPickedUpBy?: string;
  driverPickedUpById?: string;
};
export type LeadMeta = { stage: LeadStage; notes: Note[] };
export type OrderLine = { id: number; qty: number; name: string; brand: string; size: string; price: number };
export type OrderRow = typeof orders.$inferSelect;
export type EnquiryRow = typeof enquiries.$inferSelect;

export const ORDER_STATUSES: { id: OrderStatus; label: string }[] = [
  { id: "new", label: "New" },
  { id: "confirmed", label: "Confirmed" },
  { id: "packing", label: "Packing" },
  { id: "out", label: "Out for Delivery" },
  { id: "delivered", label: "Delivered" },
  { id: "cancelled", label: "Cancelled" },
];
export const LEAD_STAGES: { id: LeadStage; label: string }[] = [
  { id: "new", label: "New Lead" },
  { id: "contacted", label: "Contacted" },
  { id: "quoted", label: "Quote Sent" },
  { id: "won", label: "Closed Won" },
  { id: "lost", label: "Lost" },
  { id: "ignored", label: "Ignored" },
];
export const STATUS_IDS: readonly string[] = ORDER_STATUSES.map((item) => item.id);
export const STAGE_IDS: readonly string[] = LEAD_STAGES.map((item) => item.id);

async function readRow<T extends object>(id: number, fallback: T): Promise<T> {
  try {
    const [row] = await db.select().from(settings).where(eq(settings.id, id));
    return row ? { ...fallback, ...JSON.parse(row.data) } : fallback;
  } catch {
    return fallback;
  }
}

async function writeRow(id: number, data: unknown) {
  const json = JSON.stringify(data);
  await db.insert(settings).values({ id, data: json }).onConflictDoUpdate({ target: settings.id, set: { data: json } });
}

export async function getPromos(): Promise<Promo[]> {
  const row = await readRow<{ promos: Promo[] }>(PROMOS_ROW, { promos: [] });
  return Array.isArray(row.promos) ? row.promos.filter((promo) => promo && typeof promo.code === "string") : [];
}
export async function savePromos(promos: Promo[]) {
  await writeRow(PROMOS_ROW, { promos });
}

export async function getOrderMeta(): Promise<Record<string, OrderMeta>> {
  const row = await readRow<{ orders: Record<string, OrderMeta> }>(ORDER_META_ROW, { orders: {} });
  return row.orders && typeof row.orders === "object" ? row.orders : {};
}
export async function saveOrderMeta(map: Record<string, OrderMeta>) {
  await writeRow(ORDER_META_ROW, { orders: map });
}

export async function getLeadMeta(): Promise<Record<string, LeadMeta>> {
  const row = await readRow<{ leads: Record<string, LeadMeta> }>(LEAD_META_ROW, { leads: {} });
  return row.leads && typeof row.leads === "object" ? row.leads : {};
}
export async function saveLeadMeta(map: Record<string, LeadMeta>) {
  await writeRow(LEAD_META_ROW, { leads: map });
}

/** Generates a sequential Glova waybill number starting with "G" (e.g., G-2026-00101). */
export function formatGlovaWaybill(orderId: number, createdAt?: Date | string): string {
  const parsedDate = createdAt ? new Date(createdAt) : new Date();
  const year = Number.isNaN(parsedDate.getTime()) ? 2026 : parsedDate.getUTCFullYear();
  const seq = String(100 + Math.max(1, Math.round(orderId))).padStart(5, "0");
  return `G-${year}-${seq}`;
}

/** Generates a random 4-digit Customer Delivery OTP (1000–9999). */
export function generateCustomerOtp(): string {
  return String(randomInt(1000, 10000));
}

export function normalizeWaybillCode(raw: string): string {
  return (raw || "").trim().toUpperCase().replace(/\s+/g, "");
}

/**
 * Ensures every order (both Card and COD) has a persisted sequential Glova waybill (`G-YYYY-XXXXX`),
 * a secret 4-digit Customer Delivery OTP, and explicit COD settlement tracking.
 */
export async function ensureOrdersWaybillAndOtp(
  orderList: { id: number; createdAt?: Date | string; address?: string }[],
): Promise<Record<string, OrderMeta>> {
  const map = await getOrderMeta();
  let dirty = false;

  for (const ord of orderList) {
    if (!ord.id) continue;
    const existing = map[ord.id];
    const inferredPayment: "card" | "cod" =
      existing?.payment === "card" || existing?.payment === "cod"
        ? existing.payment
        : (ord.address || "").startsWith("[Card Payment - Pending]")
          ? "card"
          : "cod";

    const expectedWaybill =
      existing?.waybill && /^G-\d{4}-\d{5,}$/.test(existing.waybill)
        ? existing.waybill
        : formatGlovaWaybill(ord.id, ord.createdAt);

    const expectedOtp =
      existing?.deliveryOtp && /^\d{4}$/.test(existing.deliveryOtp)
        ? existing.deliveryOtp
        : generateCustomerOtp();

    const currentStatus: OrderStatus =
      existing?.status && STATUS_IDS.includes(existing.status) ? existing.status : "new";

    const expectedCodSettled =
      typeof existing?.codSettled === "boolean"
        ? existing.codSettled
        : inferredPayment === "card";

    const expectedAwb = existing?.awb?.trim() || expectedWaybill;

    if (
      !existing ||
      existing.waybill !== expectedWaybill ||
      existing.deliveryOtp !== expectedOtp ||
      typeof existing.codSettled !== "boolean" ||
      !existing.awb
    ) {
      map[ord.id] = {
        ...existing,
        status: currentStatus,
        payment: inferredPayment,
        promo: existing?.promo ?? "",
        notes: existing?.notes ?? [],
        waybill: expectedWaybill,
        awb: expectedAwb,
        deliveryOtp: expectedOtp,
        codSettled: currentStatus === "delivered" && inferredPayment === "cod" && typeof existing?.codSettled !== "boolean"
          ? false
          : expectedCodSettled,
      };
      dirty = true;
    }
  }

  if (dirty) {
    await saveOrderMeta(map);
  }
  return map;
}

/* ---------------------------- Warehouse → Driver parcel pickup reconciliation & inventory stats */

/** Orders that still hold units back from free stock: New, Confirmed and Packing. */
export const RESERVED_ORDER_STATUSES: OrderStatus[] = ["new", "confirmed", "packing"];

export function isReservedOrderStatus(status?: OrderStatus | string | null): boolean {
  return Boolean(status && RESERVED_ORDER_STATUSES.includes(status as OrderStatus));
}

/** True once the driver has physically scanned this `G-...` parcel at the warehouse door. */
export function isDriverPickupVerified(entry?: { driverPickedUpAt?: string | null } | null): boolean {
  const at = entry?.driverPickedUpAt;
  return Boolean(at && !Number.isNaN(Date.parse(String(at))));
}

type PickupStampable = { driverPickedUpAt?: string; driverPickedUpBy?: string; driverPickedUpById?: string; notes?: Note[] };

/**
 * Stamps a verified warehouse pickup scan on an order. Idempotent: re-scanning the same parcel keeps
 * the original handover time and never duplicates the audit note.
 */
export function markDriverPickup<T extends PickupStampable>(
  entry: T,
  driverName: string,
  driverId = "",
  at = new Date().toISOString(),
): { entry: T; changed: boolean } {
  if (isDriverPickupVerified(entry)) return { entry, changed: false };
  const stamp = String(at || new Date().toISOString());
  const label = driverName.trim() || "Glova driver";
  return {
    entry: {
      ...entry,
      driverPickedUpAt: stamp,
      driverPickedUpBy: label,
      driverPickedUpById: driverId || "",
      notes: [...(entry.notes ?? []), { text: `[Warehouse Pickup] Parcel scanned & verified at handover by ${label}`, at: stamp }],
    },
    changed: true,
  };
}

export type PickupReconciliation = { ready: number; dispatched: number; scanned: number; matched: boolean };

/**
 * Counts parcels packed and waiting for the courier, parcels already Out for Delivery and how many of
 * those the driver has physically scanned at pickup — the basis of both admin counters.
 */
export function pickupReconciliationOf(
  entries: { status?: OrderStatus | string | null; driverPickedUpAt?: string | null }[],
): PickupReconciliation {
  let ready = 0;
  let dispatched = 0;
  let scanned = 0;
  for (const entry of entries) {
    if (entry.status === "packing") ready += 1;
    if (entry.status !== "out") continue;
    dispatched += 1;
    if (isDriverPickupVerified(entry)) scanned += 1;
  }
  return { ready, dispatched, scanned, matched: dispatched > 0 && scanned >= dispatched };
}

export type ProductInventoryStat = { soldUnits: number; soldRevenue: number; reserved: number };

/**
 * Rolls real order history up per product for the Manage All Inventory grid: 30-day sales value (fils),
 * 30-day units sold, and units currently reserved inside open New/Confirmed/Packing orders.
 * Cancelled orders never count.
 */
export function productInventoryStats(
  orderRows: OrderRow[],
  meta: Record<string, OrderMeta>,
  windowDays = 30,
): Record<number, ProductInventoryStat> {
  const stats: Record<number, ProductInventoryStat> = {};
  const cutoff = Date.now() - Math.max(1, windowDays) * 86400000;
  for (const row of orderRows) {
    const status = orderStatus(row, meta);
    if (status === "cancelled") continue;
    const inWindow = !Number.isNaN(new Date(row.createdAt).getTime()) && new Date(row.createdAt).getTime() >= cutoff;
    for (const line of orderLines(row)) {
      const id = Number(line.id);
      if (!id) continue;
      const stat = stats[id] ?? { soldUnits: 0, soldRevenue: 0, reserved: 0 };
      const qty = Math.max(0, Math.round(Number(line.qty) || 0));
      if (inWindow) {
        stat.soldUnits += qty;
        stat.soldRevenue += Math.max(0, Math.round(Number(line.price) || 0)) * qty;
      }
      if (isReservedOrderStatus(status)) stat.reserved += qty;
      stats[id] = stat;
    }
  }
  return stats;
}

/** Carton pack size (Units/Box) per product, taken from the linked active warehouse batches. */
export function cartonPackByProduct(batches: WarehouseBatch[], barcodeToProductId: Record<string, number> = {}): Record<number, number> {
  const packs: Record<number, number> = {};
  for (const batch of batches) {
    const pack = Math.max(1, Math.round(Number(batch.unitsPerBox) || 0));
    const byId = Number(batch.productId) > 0 ? Number(batch.productId) : 0;
    const byBarcode = Number(barcodeToProductId[normalizeWaybillCode(batch.barcode)] || 0);
    const id = byId || byBarcode;
    if (!id) continue;
    packs[id] = Math.max(packs[id] ?? 0, pack);
  }
  return packs;
}

/** Remembers how an order was paid and assigns its sequential Glova Waybill & secret 4-digit OTP. */
export async function recordOrder(orderId: number, payment: "card" | "cod", promo: string) {
  try {
    const map = await getOrderMeta();
    const waybill = formatGlovaWaybill(orderId);
    map[orderId] = {
      status: "new",
      payment,
      promo,
      notes: [],
      waybill,
      awb: waybill,
      deliveryOtp: generateCustomerOtp(),
      codSettled: payment === "card",
    };
    await saveOrderMeta(map);
  } catch {
    /* The order is already saved; the dashboard then shows its defaults. */
  }
}

/* ------------------------------------------------------ Isolated Courier Portal PIN Configuration */
const DEFAULT_COURIER_TEAM_PIN = "2026";

export async function getCourierPortalPinInfo(): Promise<{ pin: string; fromEnv: boolean }> {
  const envPin = process.env.COURIER_PIN?.trim();
  if (envPin) return { pin: envPin, fromEnv: true };
  const saved = await readRow<{ courierPin?: string }>(COURIER_CONFIG_ROW, {});
  const custom = (saved.courierPin || "").trim();
  return { pin: custom.length >= 4 ? custom : DEFAULT_COURIER_TEAM_PIN, fromEnv: false };
}

export async function saveCourierPortalPin(newPin: string): Promise<void> {
  const cleaned = newPin.trim().slice(0, 32);
  if (cleaned.length < 4) return;
  await writeRow(COURIER_CONFIG_ROW, { courierPin: cleaned, updatedAt: new Date().toISOString() });
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export async function verifyCourierAccessPin(candidate: string): Promise<boolean> {
  const supplied = (candidate || "").trim();
  if (supplied.length < 4 || supplied.length > 64) return false;
  const { pin } = await getCourierPortalPinInfo();
  return safeEqualStrings(supplied, pin);
}

/* ------------------------------------------------------ In-House Driver Roster (managed 100% inside /admin) */

export type DriverStatus = "active" | "suspended";
export type Driver = {
  id: string;
  name: string;
  phone: string;
  vehicle: string;
  /** Personal 4-digit PIN used to unlock /deliver for this driver only. */
  pin: string;
  status: DriverStatus;
  createdAt: string;
};

export const DRIVER_PIN_LENGTH = 4;
const MASTER_DRIVER_ID = "dispatch-master";

/** Strict 4-digit driver PIN: digits only. */
export function normalizeDriverPin(raw: string): string {
  return (raw || "").replace(/\D/g, "").slice(0, DRIVER_PIN_LENGTH);
}

export function isValidDriverPin(raw: string): boolean {
  return new RegExp(`^\\d{${DRIVER_PIN_LENGTH}}$`).test(normalizeDriverPin(raw));
}

/** 1-tap "Generate PIN" helper — random 4-digit PIN (1000–9999). */
export function generateDriverPin(): string {
  return String(randomInt(1000, 10000));
}

/** Session identity used when a driver unlocks /deliver with the shared master Courier PIN. */
export function masterDriverIdentity(): { id: string; name: string } {
  return { id: MASTER_DRIVER_ID, name: "Glova Dispatch (Master PIN)" };
}

function sanitizeDriver(raw: unknown): Driver | null {
  if (!raw || typeof raw !== "object") return null;
  const draft = raw as Partial<Driver>;
  const name = (draft.name || "").trim().slice(0, 80);
  if (!name) return null;
  return {
    id: (draft.id || "").trim().slice(0, 48) || `drv-${randomInt(100000, 1000000).toString(36)}`,
    name,
    phone: (draft.phone || "").trim().slice(0, 32),
    vehicle: (draft.vehicle || "").trim().slice(0, 90),
    pin: normalizeDriverPin(draft.pin || ""),
    status: draft.status === "suspended" ? "suspended" : "active",
    createdAt: (draft.createdAt || "").trim() || new Date().toISOString(),
  };
}

/** Unlimited drivers, persisted as JSON in the existing settings store (no migration required). */
export async function getDrivers(): Promise<Driver[]> {
  try {
    const row = await readRow<{ drivers?: unknown[] }>(DRIVERS_ROW, {});
    if (!Array.isArray(row.drivers)) return [];
    return row.drivers.map(sanitizeDriver).filter((driver): driver is Driver => driver !== null);
  } catch {
    return [];
  }
}

export async function saveDrivers(list: Driver[]): Promise<void> {
  const cleaned = list.map(sanitizeDriver).filter((driver): driver is Driver => driver !== null);
  await writeRow(DRIVERS_ROW, { drivers: cleaned, updatedAt: new Date().toISOString() });
}

export function findDriverInRoster(roster: Driver[], driverId?: string): Driver | null {
  const id = (driverId || "").trim();
  if (!id) return null;
  return roster.find((driver) => driver.id === id) ?? null;
}

/** Resolves the display name of the driver who delivered an order. */
export function driverNameOf(roster: Driver[], driverId?: string, fallbackName?: string): string {
  const saved = findDriverInRoster(roster, driverId);
  if (saved) return saved.name;
  return (fallbackName || "").trim();
}

/** Matches a personal 4-digit PIN against the roster — suspended drivers are returned too for a clear error. */
export async function findDriverByPin(pin: string): Promise<Driver | null> {
  const cleaned = normalizeDriverPin(pin);
  if (!isValidDriverPin(cleaned)) return null;
  const roster = await getDrivers();
  return roster.find((driver) => driver.pin === cleaned) ?? null;
}

export async function isDriverPinTaken(pin: string, ignoreDriverId?: string): Promise<boolean> {
  const cleaned = normalizeDriverPin(pin);
  if (!isValidDriverPin(cleaned)) return false;
  const roster = await getDrivers();
  return roster.some((driver) => driver.pin === cleaned && driver.id !== (ignoreDriverId || "").trim());
}

/** Counts one use of a promo code. */
export async function usePromo(promo?: Promo) {
  if (!promo) return;
  try {
    const list = await getPromos();
    const used = list.find((item) => item.code === promo.code);
    if (!used) return;
    used.uses = (Number(used.uses) || 0) + 1;
    await savePromos(list);
  } catch {
    /* The order still goes through. */
  }
}

export function orderStatus(row: OrderRow, meta: Record<string, OrderMeta>): OrderStatus {
  const status = meta[row.id]?.status;
  return status && STATUS_IDS.includes(status) ? status : "new";
}

/** New orders store the payment method; older ones are recognised by the address marker. */
export function orderPayment(row: OrderRow, meta: Record<string, OrderMeta>): "card" | "cod" {
  const payment = meta[row.id]?.payment;
  if (payment === "card" || payment === "cod") return payment;
  return row.address.startsWith("[Card Payment - Pending]") ? "card" : "cod";
}

export function leadStage(row: EnquiryRow, meta: Record<string, LeadMeta>): LeadStage {
  const stage = meta[row.id]?.stage;
  return stage && STAGE_IDS.includes(stage) ? stage : "new";
}

export function orderLines(row: OrderRow): OrderLine[] {
  try {
    const parsed: unknown = JSON.parse(row.items);
    return Array.isArray(parsed) ? (parsed as OrderLine[]) : [];
  } catch {
    return [];
  }
}

/** The phone number is stored inside the address as "… · Phone: …". */
export function phoneOf(text: string): string {
  const hit = /Phone:\s*([^·]+)/.exec(text);
  return hit ? hit[1].trim() : "";
}

export const digitsOf = (value: string) => value.replace(/\D/g, "");

/**
 * Normalises a phone number for comparison: digits only, international prefix "00" dropped, and the
 * UAE local trunk "0" rewritten to the 971 country code. So "+971 50 123 4567", "00971-50-1234567",
 * "0501234567" and "501234567" all resolve to the same subscriber.
 */
export function normalizePhoneDigits(value: string): string {
  let digits = digitsOf(value);
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `971${digits.slice(1)}`;
  return digits;
}

/** True when two phone numbers (in any local/international format) belong to the same line. */
export function phonesMatch(left: string, right: string): boolean {
  const a = normalizePhoneDigits(left);
  const b = normalizePhoneDigits(right);
  if (a.length < 7 || b.length < 7) return false;
  return a === b || a.endsWith(b) || b.endsWith(a);
}

/** Company of a wholesale enquiry, taken from the message ("Company: …") or the subject. */
export function companyOf(row: EnquiryRow): string {
  const fromMessage = /^Company:\s*(.+)$/m.exec(row.message)?.[1];
  // Subjects start with a track tag such as "[Wholesale Buyer] Lina Beauty".
  const fromTag = /^\[[^\]]+\]\s*(.+)$/.exec(row.subject)?.[1];
  const fromSubject = /-\s*(.+)$/.exec(row.subject)?.[1];
  return (fromTag ?? fromMessage ?? fromSubject ?? "").trim();
}

export type Customer = { key: string; email: string; name: string; phone: string; spend: number; orders: number; lastOrder: string; tags: string[] };

/** Groups orders and enquiries by e-mail address into customer profiles with segment tags. */
export function buildCustomers(orderRows: OrderRow[], enquiryRows: EnquiryRow[], orderMeta: Record<string, OrderMeta>): Customer[] {
  const map = new Map<string, Customer>();
  const add = (email: string): Customer => {
    const key = email.trim().toLowerCase() || "no-email";
    let customer = map.get(key);
    if (!customer) {
      customer = { key, email: email.trim(), name: "", phone: "", spend: 0, orders: 0, lastOrder: "", tags: [] };
      map.set(key, customer);
    }
    return customer;
  };
  for (const row of orderRows) {
    const customer = add(row.email);
    customer.name = customer.name || row.name;
    customer.phone = customer.phone || phoneOf(row.address);
    if (orderStatus(row, orderMeta) === "cancelled") continue;
    customer.orders += 1;
    customer.spend += row.total;
    const at = row.createdAt.toISOString();
    if (at > customer.lastOrder) customer.lastOrder = at;
  }
  for (const row of enquiryRows) {
    const customer = add(row.email);
    customer.name = customer.name || row.name;
    customer.phone = customer.phone || row.phone;
    if (row.type === "wholesale" && !customer.tags.includes("B2B Wholesale")) customer.tags.push("B2B Wholesale");
  }
  for (const customer of map.values()) {
    if (customer.spend >= 200000) customer.tags.unshift("VIP");
    if (customer.orders >= 2) customer.tags.push("Repeat Buyer");
    if (customer.orders === 0) customer.tags.push("New");
  }
  return [...map.values()].sort((a, b) => b.spend - a.spend);
}

/** Figures for the Overview dashboard. Cancelled orders are left out of money and delivery rates. */
export function dashboard(
  orderRows: OrderRow[],
  orderMeta: Record<string, OrderMeta>,
  catalog: { id: number; name: string; stock: number | null; visible: boolean }[],
  enquiryRows: EnquiryRow[],
  leadMeta: Record<string, LeadMeta>,
  economics: Record<string, ProductEconomics> = {}
) {
  const active = orderRows.filter((row) => orderStatus(row, orderMeta) !== "cancelled");
  const revenue = active.reduce((sum, row) => sum + row.total, 0);
  const delivered = active.filter((row) => orderStatus(row, orderMeta) === "delivered").length;
  const sold = new Map<number, number>();
  for (const row of active) for (const line of orderLines(row)) sold.set(line.id, (sold.get(line.id) ?? 0) + line.qty);
  const card = active.filter((row) => orderPayment(row, orderMeta) === "card").length;
  const netProfit = active.reduce((total, row) => total + orderProfit(orderLines(row), economics), 0);
  return {
    revenue,
    netProfit,
    aov: active.length ? Math.round(revenue / active.length) : 0,
    fulfillment: active.length ? Math.round((delivered / active.length) * 100) : 0,
    skus: catalog.filter((item) => item.visible).length,
    newLeads: enquiryRows.filter((row) => leadStage(row, leadMeta) === "new").length,
    newOrders: orderRows.filter((row) => orderStatus(row, orderMeta) === "new").length,
    orders: active.length,
    card,
    cod: active.length - card,
    top: [...sold]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id, qty]) => ({ qty, name: catalog.find((item) => item.id === id)?.name ?? `Product #${id}` })),
    lowStock: catalog.filter((item) => item.stock !== null && item.stock <= 10).sort((a, b) => (a.stock ?? 0) - (b.stock ?? 0)),
  };
}
export type Dashboard = ReturnType<typeof dashboard>;

/* ------------------------------------------------------ subscribers and product galleries */

const SUBSCRIBER_META_ROW = 7;
const GALLERY_ROW = 8;

export type SubscriberStatus = "active" | "paused" | "unsubscribed";
export type SubscriberMeta = { status: SubscriberStatus; tags: string; notes: string };
export const SUBSCRIBER_STATUSES: { id: SubscriberStatus; label: string }[] = [
  { id: "active", label: "Active" },
  { id: "paused", label: "Paused" },
  { id: "unsubscribed", label: "Unsubscribed" },
];
const SUBSCRIBER_STATUS_IDS: readonly string[] = SUBSCRIBER_STATUSES.map((item) => item.id);

/** A subscriber's status, tags and note. Subscribers without a saved entry count as active. */
export function subscriberMeta(meta: Record<string, SubscriberMeta>, id: number): SubscriberMeta {
  const saved = meta[id];
  const status = saved?.status;
  return { status: status && SUBSCRIBER_STATUS_IDS.includes(status) ? status : "active", tags: saved?.tags ?? "", notes: saved?.notes ?? "" };
}

export async function getSubscriberMeta(): Promise<Record<string, SubscriberMeta>> {
  const row = await readRow<{ subscribers: Record<string, SubscriberMeta> }>(SUBSCRIBER_META_ROW, { subscribers: {} });
  return row.subscribers && typeof row.subscribers === "object" ? row.subscribers : {};
}
export async function saveSubscriberMeta(map: Record<string, SubscriberMeta>) {
  await writeRow(SUBSCRIBER_META_ROW, { subscribers: map });
}

/** Extra product photos, keyed by product id. The first photo is the product's main image. */
export type Galleries = Record<string, string[]>;

export async function getGalleries(): Promise<Galleries> {
  const row = await readRow<{ galleries: Galleries }>(GALLERY_ROW, { galleries: {} });
  return row.galleries && typeof row.galleries === "object" ? row.galleries : {};
}
export async function saveGalleries(galleries: Galleries) {
  await writeRow(GALLERY_ROW, { galleries });
}

/** The photos of a product in order: its main image first, then the saved gallery photos. */
export function galleryFor(product: { id: number; image: string }, galleries: Galleries): string[] {
  const saved = galleries[product.id];
  const extra: string[] = Array.isArray(saved) ? saved.filter((src) => typeof src === "string" && !!src) : [];
  return [product.image, ...extra.filter((src) => src !== product.image)];
}


/* ------------------------------------------------------ product economics and audit */
const ECONOMICS_ROW = 30;
const AUDIT_ROW = 31;
export type ProductEconomics = { costPrice?: number | null; wholesalePrice?: number | null; wholesaleMoq?: number | null };
export type AuditEntry = { id: string; actor: string; action: string; detail: string; at: string };
export async function getProductEconomics(): Promise<Record<string, ProductEconomics>> {
  const row = await readRow<{ products: Record<string, ProductEconomics> }>(ECONOMICS_ROW, { products: {} });
  return row.products && typeof row.products === "object" ? row.products : {};
}
export async function saveProductEconomics(map: Record<string, ProductEconomics>) { await writeRow(ECONOMICS_ROW, { products: map }); }
export function orderProfit(lines: OrderLine[], economics: Record<string, ProductEconomics>) {
  return lines.reduce((sum, line) => sum + (line.price - (economics[line.id]?.costPrice ?? 0)) * line.qty, 0);
}
export async function getAuditLog(): Promise<AuditEntry[]> {
  const row = await readRow<{ entries: AuditEntry[] }>(AUDIT_ROW, { entries: [] });
  return Array.isArray(row.entries) ? row.entries.slice(0, 50) : [];
}
export async function recordAudit(actor: string, action: string, detail: string) {
  try {
    const entries = await getAuditLog();
    entries.unshift({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, actor, action, detail: detail.slice(0, 300), at: new Date().toISOString() });
    await writeRow(AUDIT_ROW, { entries: entries.slice(0, 50) });
  } catch { /* Auditing never blocks the operation. */ }
}


/* ------------------------------------------------------ unlimited WMS batches (JSON settings, no migration) */
const WAREHOUSE_ROW = 40;

export async function getWarehouseBatches(): Promise<WarehouseBatch[]> {
  const row = await readRow<{ batches: WarehouseBatch[] }>(WAREHOUSE_ROW, { batches: [] });
  return Array.isArray(row.batches) ? row.batches : [];
}
export async function saveWarehouseBatches(batches: WarehouseBatch[]) { await writeRow(WAREHOUSE_ROW, { batches }); }
export async function syncWarehouseStock(productId: number, batches: WarehouseBatch[]) {
  if (!productId) return;
  const stock = batches.filter((batch) => batch.productId === productId).reduce((sum, batch) => sum + warehouseUnits(batch), 0);
  await db.update(products).set({ stock }).where(eq(products.id, productId));
}


/* ------------------------------------------------------------------ *
 * Verified-buyer product reviews (Amazon-style, published immediately).
 * ------------------------------------------------------------------ */

// Review vocabulary lives in a client-safe module so browser bundles never pull in the database.
export { REVIEW_SKIN_LABELS, REVIEW_SKIN_TYPES } from "@/lib/review-labels";
export type { ReviewSkinType } from "@/lib/review-labels";
import { REVIEW_SKIN_TYPES } from "@/lib/review-labels";

export async function getReviews(): Promise<ProductReview[]> {
  const row = await readRow<{ reviews: ProductReview[] }>(REVIEWS_ROW, { reviews: [] });
  if (!Array.isArray(row.reviews)) return [];
  return row.reviews.filter(
    (review): review is ProductReview =>
      !!review &&
      typeof review === "object" &&
      Number.isSafeInteger(review.productId) &&
      Number.isSafeInteger(review.orderId) &&
      typeof review.comment === "string",
  );
}

export async function saveReviews(reviews: ProductReview[]) {
  await writeRow(REVIEWS_ROW, { reviews });
}

/** Rolls a list of reviews up into the average, total and 5★→1★ breakdown. */
export function summarizeReviews(reviews: ProductReview[]): ReviewSummary {
  if (reviews.length === 0) return EMPTY_REVIEW_SUMMARY;
  const distribution = [0, 0, 0, 0, 0];
  let total = 0;
  for (const review of reviews) {
    const stars = Math.min(5, Math.max(1, Math.round(review.rating)));
    distribution[5 - stars] += 1;
    total += review.rating;
  }
  return { count: reviews.length, average: Math.round((total / reviews.length) * 10) / 10, distribution };
}

/** One summary per product id — fed to the storefront cards so they render ★ 4.9 (12). */
export function reviewSummaries(reviews: ProductReview[]): Record<number, ReviewSummary> {
  const grouped = new Map<number, ProductReview[]>();
  for (const review of reviews) {
    const bucket = grouped.get(review.productId);
    if (bucket) bucket.push(review);
    else grouped.set(review.productId, [review]);
  }
  const out: Record<number, ReviewSummary> = {};
  for (const [productId, list] of grouped) out[productId] = summarizeReviews(list);
  return out;
}

export type ReviewEligibility = {
  eligible: boolean;
  reason: "ok" | "no_order" | "not_delivered" | "not_in_order" | "already_reviewed";
  orderId?: number;
  name?: string;
  email?: string;
};

/** True only for the terminal positive states a buyer is allowed to review against. */
export function isReviewableStatus(status: OrderStatus | string | null | undefined): boolean {
  return status === "delivered" || status === "completed";
}

/**
 * Server-side verification: the order must exist, must be Delivered, must contain the product and must
 * not already carry a review for it. `orderId` comes from the magic `?review=` link or browser storage;
 * `lookup` is the manual fallback and is a PHONE NUMBER ONLY — the number the customer ordered with.
 */
export async function resolveReviewOrder(input: { productId: number; orderId?: number; lookup?: string }): Promise<ReviewEligibility> {
  const productId = Number(input.productId);
  if (!Number.isSafeInteger(productId) || productId <= 0) return { eligible: false, reason: "no_order" };

  const existing = await getReviews();
  const alreadyReviewed = (orderId: number) => existing.some((review) => review.productId === productId && review.orderId === orderId);

  /** Magic link / browser storage path: the order id is already known. */
  const explicitId = Number(input.orderId);
  if (Number.isSafeInteger(explicitId) && explicitId > 0) {
    const row = (await db.select().from(orders).where(eq(orders.id, explicitId)))[0];
    if (!row) return { eligible: false, reason: "no_order" };
    const meta = await getOrderMeta();
    if (!isReviewableStatus(orderStatus(row, meta))) return { eligible: false, reason: "not_delivered", orderId: row.id, name: row.name, email: row.email };
    if (!orderLines(row).some((line) => line.id === productId)) return { eligible: false, reason: "not_in_order", orderId: row.id, name: row.name, email: row.email };
    if (alreadyReviewed(row.id)) return { eligible: false, reason: "already_reviewed", orderId: row.id, name: row.name, email: row.email };
    return { eligible: true, reason: "ok", orderId: row.id, name: row.name, email: row.email };
  }

  /**
   * Manual path — PHONE NUMBER ONLY.
   *
   * The customer types the phone number they ordered with (any format: "+971 50 123 4567",
   * "0501234567", "971-50-1234567"). The number lives inside the address column, so the candidate
   * Delivered orders are scanned newest-first for one that contains this product and has not been
   * reviewed yet. A phone number with several past orders therefore still resolves to the right one.
   */
  const typed = normalizePhoneDigits(String(input.lookup ?? ""));
  if (typed.length < 7) return { eligible: false, reason: "no_order" };

  const candidates = await db.select().from(orders).orderBy(desc(orders.createdAt)).limit(500);
  // Normalised comparison, so "+971 50 123 4567", "00971501234567", "0501234567" and "501234567"
  // all find the same delivered order.
  const matching = candidates.filter((candidate) => phonesMatch(phoneOf(candidate.address), typed));
  if (matching.length === 0) return { eligible: false, reason: "no_order" };

  const meta = await getOrderMeta();
  let fallback: ReviewEligibility = { eligible: false, reason: "no_order" };
  for (const row of matching) {
    const base = { orderId: row.id, name: row.name, email: row.email };
    if (!isReviewableStatus(orderStatus(row, meta))) {
      if (fallback.reason === "no_order") fallback = { eligible: false, reason: "not_delivered", ...base };
      continue;
    }
    if (!orderLines(row).some((line) => line.id === productId)) {
      if (fallback.reason === "no_order" || fallback.reason === "not_delivered") fallback = { eligible: false, reason: "not_in_order", ...base };
      continue;
    }
    if (alreadyReviewed(row.id)) {
      fallback = { eligible: false, reason: "already_reviewed", ...base };
      continue;
    }
    return { eligible: true, reason: "ok", ...base };
  }
  return fallback;
}


/* ------------------------------------------------------------------ *
 * First-to-pay stock protection
 *
 * Adding to the bag never reserves anything — the bag lives in the browser. Stock is claimed only
 * when an order is actually submitted, with a single conditional UPDATE per product, so PostgreSQL
 * decides the winner: two shoppers racing for the last unit cannot both succeed.
 * ------------------------------------------------------------------ */

export type StockClaimItem = { id: number; qty: number; name?: string };
export type StockShortage = { id: number; name: string; requested: number; available: number };
export type StockClaimResult = { ok: true } | { ok: false; soldOut: StockShortage[] };

/**
 * Atomically deducts every tracked product in the order.
 *
 *   UPDATE products SET stock = stock - qty WHERE id = ? AND stock IS NOT NULL AND stock >= qty
 *
 * A row count of 0 means the units are gone (or the product is untracked). On any shortage the
 * already-claimed units are put straight back, so an order is never half-reserved.
 */
export async function claimOrderStock(items: StockClaimItem[]): Promise<StockClaimResult> {
  const claimed: { id: number; qty: number }[] = [];
  const soldOut: StockShortage[] = [];

  for (const item of items) {
    const id = Math.round(Number(item.id) || 0);
    const qty = Math.max(0, Math.round(Number(item.qty) || 0));
    if (!id || !qty) continue;

    const updated = await db
      .update(products)
      .set({ stock: sql`${products.stock} - ${qty}` })
      .where(and(eq(products.id, id), isNotNull(products.stock), gte(products.stock, qty)))
      .returning({ id: products.id });

    if (updated.length > 0) {
      claimed.push({ id, qty });
      continue;
    }

    // No row updated: either the product is untracked (stock IS NULL → always sellable) or the
    // units genuinely ran out.
    const [current] = await db
      .select({ id: products.id, name: products.name, stock: products.stock })
      .from(products)
      .where(eq(products.id, id));
    if (current && current.stock !== null) {
      soldOut.push({
        id,
        name: item.name || current.name || `Product #${id}`,
        requested: qty,
        available: Math.max(0, current.stock),
      });
    }
  }

  if (soldOut.length > 0) {
    await releaseOrderStock(claimed);
    return { ok: false, soldOut };
  }
  return { ok: true };
}

/** Gives stock back — used when an order insert fails or a card session cannot be opened. */
export async function releaseOrderStock(items: { id: number; qty: number }[]): Promise<void> {
  for (const item of items) {
    const id = Math.round(Number(item.id) || 0);
    const qty = Math.max(0, Math.round(Number(item.qty) || 0));
    if (!id || !qty) continue;
    try {
      await db
        .update(products)
        .set({ stock: sql`${products.stock} + ${qty}` })
        .where(and(eq(products.id, id), isNotNull(products.stock)));
    } catch {
      /* Best-effort repair: the admin can always re-sync stock from the warehouse. */
    }
  }
}

/** Customer-facing sold-out notice for the checkout endpoints. */
export function soldOutMessage(shortages: StockShortage[]): string {
  const first = shortages[0];
  if (!first) return "A product in your bag is no longer available. Refresh the collection and try again.";
  if (shortages.length > 1) {
    return `Sorry — ${shortages.length} products in your bag just sold out. Another shopper completed checkout first. Please update your bag and try again.`;
  }
  if (first.available <= 0) {
    return `Sorry — "${first.name}" has just sold out. Another shopper completed checkout first.`;
  }
  return `Only ${first.available} left of "${first.name}" — another shopper completed checkout first. Please reduce the quantity and try again.`;
}

/* ------------------------------------------------------------------ *
 * 30-day sales social proof & category best-seller ranking
 * ------------------------------------------------------------------ */

/**
 * Real units sold per product over the trailing window across non-cancelled orders. Cancelled
 * orders never count, exactly like the rest of the dashboard.
 */
export function monthlyUnitsByProduct(orderRows: OrderRow[], meta: Record<string, OrderMeta>, windowDays = 30): Record<number, number> {
  const units: Record<number, number> = {};
  const cutoff = Date.now() - Math.max(1, windowDays) * 86400000;
  for (const row of orderRows) {
    if (orderStatus(row, meta) === "cancelled") continue;
    const created = new Date(row.createdAt).getTime();
    if (Number.isNaN(created) || created < cutoff) continue;
    for (const line of orderLines(row)) {
      const id = Number(line.id);
      if (!id) continue;
      units[id] = (units[id] ?? 0) + Math.max(0, Math.round(Number(line.qty) || 0));
    }
  }
  return units;
}

/**
 * Builds the per-product social-proof view model:
 *   · tier       → "50+ bought in past month" (only from 5 units sold, never the exact number)
 *   · categoryRank → 1..3 inside its own category (only products with 3+ units are ranked)
 *   · overallRank  → 1 only for the single overall best seller
 * Anything worse than #3 is dropped, so a rank badge can never be discouraging.
 */
export function salesProofByProduct(
  orderRows: OrderRow[],
  meta: Record<string, OrderMeta>,
  catalog: { id: number; category: string }[],
  windowDays = 30,
): Record<number, SalesProof> {
  const units = monthlyUnitsByProduct(orderRows, meta, windowDays);
  const categoryOf = new Map<number, string>();
  for (const product of catalog) categoryOf.set(Number(product.id), String(product.category || "").trim());

  // Ranked candidates: every catalog product (plus anything sold) that moved 3+ units.
  const candidates = [...new Set([...catalog.map((product) => Number(product.id)), ...Object.keys(units).map(Number)])]
    .filter((id) => id > 0 && (units[id] ?? 0) >= MIN_UNITS_FOR_BEST_SELLER)
    .sort((a, b) => (units[b] ?? 0) - (units[a] ?? 0) || a - b);

  const byCategory = new Map<string, number[]>();
  for (const id of candidates) {
    const category = categoryOf.get(id) ?? "";
    if (!category) continue;
    const bucket = byCategory.get(category);
    if (bucket) bucket.push(id);
    else byCategory.set(category, [id]);
  }
  const categoryRank = new Map<number, number>();
  for (const list of byCategory.values()) {
    list.forEach((id, index) => {
      const rank = index + 1;
      if (rank <= MAX_BEST_SELLER_RANK) categoryRank.set(id, rank);
    });
  }
  const overallBest = candidates[0] ?? 0;

  const proof: Record<number, SalesProof> = {};
  for (const [key, count] of Object.entries(units)) {
    const id = Number(key);
    proof[id] = {
      units30: count,
      tier: salesTier(count),
      categoryRank: categoryRank.get(id) ?? null,
      overallRank: id === overallBest ? 1 : null,
    };
  }
  return proof;
}

/** The single product's social proof, loaded straight from PostgreSQL for the product page. */
export async function getProductSalesProof(productId: number, category: string): Promise<SalesProof> {
  const id = Number(productId);
  if (!Number.isSafeInteger(id) || id <= 0) return EMPTY_SALES_PROOF;
  try {
    const [orderRows, meta, catalogRows] = await Promise.all([
      db.select().from(orders).orderBy(desc(orders.createdAt)).limit(500),
      getOrderMeta(),
      db.select({ id: products.id, category: products.category }).from(products),
    ]);
    // Make sure the product being viewed is part of the ranking universe.
    const catalog = catalogRows.some((row) => row.id === id) ? catalogRows : [...catalogRows, { id, category }];
    return salesProofByProduct(orderRows, meta, catalog)[id] ?? EMPTY_SALES_PROOF;
  } catch {
    return EMPTY_SALES_PROOF;
  }
}
