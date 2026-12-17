import { eq } from "drizzle-orm";
import { db } from "@/db";
import { enquiries, orders, products, settings } from "@/db/schema";

/**
 * CRM and ERP data (promo codes, order status and notes, lead stages and notes) is stored in
 * dedicated rows of the existing settings table as JSON, so no database migration is needed.
 */
const PROMOS_ROW = 3;
const ORDER_META_ROW = 4;
const LEAD_META_ROW = 5;

export type Promo = { code: string; type: "percent" | "fixed"; value: number; minOrder: number; active: boolean; uses: number };
export type OrderStatus = "new" | "confirmed" | "packing" | "out" | "delivered" | "cancelled";
export type LeadStage = "new" | "contacted" | "quoted" | "won" | "lost";
export type Note = { text: string; at: string };
export type OrderMeta = { status: OrderStatus; payment: "card" | "cod"; promo: string; notes: Note[]; courier?: string; awb?: string; customerNotifiedStatus?: string; customerNotifiedAt?: string; customerNotifyError?: string };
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

/** Remembers how an order was paid. A failure here never blocks the order itself. */
export async function recordOrder(orderId: number, payment: "card" | "cod", promo: string) {
  try {
    const map = await getOrderMeta();
    map[orderId] = { status: "new", payment, promo, notes: [] };
    await saveOrderMeta(map);
  } catch {
    /* The order is already saved; the dashboard then shows its defaults. */
  }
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
export type WarehouseBatch = {
  id: string; productId: number; barcode: string; title: string; image: string;
  boxes: number; unitsPerBox: number; looseUnits: number; expiry: string; costPrice: number | null;
};
export const warehouseUnits = (batch: Pick<WarehouseBatch, "boxes" | "unitsPerBox" | "looseUnits">) => Math.max(0, batch.boxes) * Math.max(1, batch.unitsPerBox) + Math.max(0, batch.looseUnits);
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
