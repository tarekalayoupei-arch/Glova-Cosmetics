"use server";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { enquiries, orders, products, settings, subscribers } from "@/db/schema";
import { closeAdminSession, getAdminActor, openAdminSession, openStaffSession } from "@/lib/admin-auth";
import type { AdminRole } from "@/lib/team";
import { removeStaffAccount, saveStaffAccount, setStaffActive } from "@/lib/team";
import { DEFAULT_MAINTENANCE_MESSAGE, defaultSettings, getSettings, saveSettings, type SiteSettings, type TextSettingKey } from "@/lib/settings";
import { sendTestAlert, notifyCustomerOrderConfirmation, notifyCustomerOrderStatus, cleanDeliveryOtp, customerWaybill } from "@/lib/notify";
import type { CustomerNotifyResult, CustomerOrderStatus } from "@/lib/notify";
import { arabicFieldsFromForm, getAllProducts, productColumns } from "@/lib/products";
import { STATUS_IDS, STAGE_IDS, ensureOrdersWaybillAndOtp, formatGlovaWaybill, generateCustomerOtp, getCourierPortalPinInfo, getGalleries, getLeadMeta, getOrderMeta, getPromos, getSubscriberMeta, normalizeWaybillCode, orderPayment, orderStatus, saveCourierPortalPin, saveGalleries, saveLeadMeta, saveOrderMeta, savePromos, saveSubscriberMeta, verifyCourierAccessPin, type DeliveryAttempt, type LeadStage, type OrderStatus, type Promo, getProductEconomics, saveProductEconomics, recordAudit, orderLines, phoneOf, getWarehouseBatches, saveWarehouseBatches, warehouseUnits, getDrivers, saveDrivers, findDriverByPin, findDriverInRoster,
  masterDriverIdentity, normalizeDriverPin, isValidDriverPin, generateDriverPin, isDriverPinTaken, driverNameOf,
  DRIVER_PIN_LENGTH,
  type Driver, type DriverStatus,
  cartonPackByProduct, isDriverPickupVerified, markDriverPickup, productInventoryStats, getReviews, saveReviews } from "@/lib/operations";
import type { WarehouseBatch } from "@/lib/operations";
import { whatsappNumber } from "@/lib/phone";

async function guard(roles: AdminRole[] = ["super", "warehouse", "b2b"]) {
  const actor = await getAdminActor();
  if (!actor) redirect("/admin?login=invalid");
  // Guest preview: the visitor may open and interact with every screen. Nothing is ever written, because
  // each mutating action below short-circuits with a simulated success before it reaches the database.
  if (actor.role === "guest") return actor;
  if (!roles.includes(actor.role)) redirect("/admin");
  return actor;
}

/**
 * Silent write sandbox for the Guest preview role.
 *
 * Every mutating server action checks this FIRST - before any database or operations-store access - and
 * returns `{ ok: true, simulated: true }`, so a guest can click, edit, toggle and delete across all screens
 * with zero impact on live data, activity logs or e-mail side effects.
 */
async function isGuestPreviewSession(): Promise<boolean> {
  try {
    const actor = await getAdminActor();
    return actor?.role === "guest";
  } catch {
    return false;
  }
}

/** What a sandboxed mutating action returns instead of touching the store. */
const SIMULATED_WRITE = { ok: true, simulated: true } as const;

async function deliverCustomerNotification(id: number, status: CustomerOrderStatus, courier: string, awb: string, force = false, waybillHint = "", otpHint = ""): Promise<CustomerNotifyResult> {
  // Guest preview: no customer e-mail is ever dispatched and no notification state is written.
  if (await isGuestPreviewSession()) return { ok: true, simulated: true, sentAt: new Date().toISOString(), status } as CustomerNotifyResult;
  const meta = await getOrderMeta();
  const current = meta[id];
  if (!force && current?.customerNotifiedStatus === status && current.customerNotifiedAt && !current.customerNotifyError) {
    return { ok: true, sentAt: current.customerNotifiedAt, status };
  }
  if ((await getSettings()).adminCustomerEmails === "false") return { ok: false, error: "Automatic customer status emails are disabled in Master Control Panel.", status };
  const [record] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!record) return { ok: false, error: "Order not found.", status };
  // The sequential Glova waybill and the secret 4-digit Customer Delivery OTP are generated and
  // persisted BEFORE the e-mail is built, so a customer never receives a status update without a PIN.
  const ensured = await ensureOrdersWaybillAndOtp([{ id: record.id, createdAt: record.createdAt, address: record.address }]);
  const shipment = ensured[id] ?? current;
  const waybill = shipment?.waybill || waybillHint || awb || formatGlovaWaybill(record.id, record.createdAt);
  const deliveryOtp = cleanDeliveryOtp(shipment?.deliveryOtp) || cleanDeliveryOtp(otpHint);
  const order = {
    ...record,
    createdAt: record.createdAt.toISOString(),
    phone: phoneOf(record.address),
    payment: current?.payment ?? "cod",
    promo: current?.promo ?? "",
    items: orderLines(record),
    waybill: customerWaybill({ id: record.id, createdAt: record.createdAt, waybill, awb }, awb),
    deliveryOtp,
  };
  const result = await notifyCustomerOrderStatus(order, status, courier, awb);
  meta[id] = {
    ...current,
    waybill,
    deliveryOtp: deliveryOtp || current?.deliveryOtp,
    customerNotifiedStatus: status,
    customerNotifiedAt: result.sentAt || current?.customerNotifiedAt,
    customerNotifyError: result.error || "",
  };
  await saveOrderMeta(meta);
  return result;
}

export async function getCustomerNotificationMeta(id: number) {
  await guard(["super", "warehouse"]);
  const meta = await getOrderMeta();
  return {
    status: meta[id]?.customerNotifiedStatus || "",
    at: meta[id]?.customerNotifiedAt || "",
    error: meta[id]?.customerNotifyError || "",
  };
}

export async function resendCustomerNotification(id: number) {
  // Guest preview: never send a real customer e-mail.
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<CustomerNotifyResult>;
  await guard(["super", "warehouse"]);
  const meta = await getOrderMeta();
  const status: CustomerOrderStatus = (meta[id]?.customerNotifiedStatus || meta[id]?.status) === "out" ? "out" : "packing";
  const result = await deliverCustomerNotification(id, status, meta[id]?.courier || "", meta[id]?.awb || "", true);
  revalidatePath("/admin", "page");
  return result;
}

export async function login(fd: FormData) {
  if (!(await openAdminSession(fd.get("password")))) redirect("/admin?login=invalid");
  redirect("/admin");
}
export async function logout() {
  await closeAdminSession();
  redirect("/admin");
}

/** Settings that are on/off switches in System Settings. */
const SWITCH_KEYS = ["enableOrdering", "enableCardPayment", "emailAlertsEnabled", "alertOnNewOrder", "alertOnWholesale", "alertOnBrandSupply", "alertOnContact", "featureCheckout", "featureStripe", "featureCod", "featurePromoCodes", "featureLowStockCounter", "featureBrands", "featurePartnerPage", "featureWholesaleNav", "featureNewsletter", "featureWhatsApp", "featureRatings", "featureArabic", "adminStrictPrintLock", "adminCustomerEmails", "adminFefoAlerts", "adminLowStockBanner", "adminProfitDisplay", "adminBarcodeScan"] as const;

/** The eight footer policy fields, editable in the dedicated Policies tab. */
const POLICY_KEYS = [
  "shippingPolicy", "shippingPolicyAr", "returnPolicy", "returnPolicyAr", "privacyPolicy", "privacyPolicyAr", "termsPolicy", "termsPolicyAr",
] as const satisfies readonly (keyof SiteSettings)[];

export async function updateSettings(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super"]);
  // Start from what is stored and only overwrite fields this form actually sent.
  const s = await getSettings();
  for (const k of Object.keys(defaultSettings) as TextSettingKey[]) {
    // Both switches are checkboxes: an unchecked box sends nothing, so they are saved below.
    if (k === "enableOrdering" || k === "enableCardPayment") continue;
    if (fd.has(k)) s[k] = String(fd.get(k) ?? "");
  }
  // Every switch is a checkbox: an unchecked box sends nothing, so each one arrives with a "*Present" marker.
  for (const key of SWITCH_KEYS) {
    if (fd.has(`${key}Present`)) s[key] = fd.get(key) === "on" ? "true" : "false";
  }
  // Maintenance mode is a real boolean. Only forms that send its marker (System Settings) can change it.
  if (fd.has("maintenanceModePresent")) s.maintenanceMode = fd.get("maintenanceMode") === "on";
  if (fd.has("maintenanceMessage")) s.maintenanceMessage = String(fd.get("maintenanceMessage") ?? "").trim() || DEFAULT_MAINTENANCE_MESSAGE;
  await saveSettings(s);
  revalidatePath("/", "layout");
  redirect("/admin?tab=settings&saved=1");
}

/** Saves only the four footer policies, leaving every other setting untouched. */
export async function updatePolicies(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super"]);
  const s = await getSettings();
  for (const k of POLICY_KEYS) s[k] = String(fd.get(k) ?? "").trim();
  await saveSettings(s);
  revalidatePath("/", "layout");
  redirect("/admin?tab=settings&saved=1");
}

function productFromForm(fd: FormData) {
  const stockValue = String(fd.get("stock") ?? "").trim();
  const stock = stockValue ? Math.max(0, Math.round(Number(stockValue))) : null;
  return {
    brand: String(fd.get("brand") ?? "").trim(),
    name: String(fd.get("name") ?? "").trim(),
    size: String(fd.get("size") ?? "").trim(),
    category: String(fd.get("category") ?? "").trim(),
    description: String(fd.get("description") ?? "").trim(),
    price: Math.round(parseFloat(String(fd.get("price"))) * 100) || 0,
    image: String(fd.get("image") ?? "").trim(),
    lifestyleImage: String(fd.get("lifestyleImage") ?? "").trim(),
    rating: Math.min(5, Math.max(0, parseFloat(String(fd.get("rating"))) || 4.8)),
    visible: fd.get("visible") === "on",
    featured: fd.get("featured") === "on",
    stock: Number.isFinite(stock) ? stock : null,
    badge: String(fd.get("badge") ?? "").trim(),
    sortOrder: Math.round(Number(fd.get("sortOrder"))) || 0,
  };
}
export async function saveProduct(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super"]);
  const id = Number(fd.get("id"));
  const data = productFromForm(fd);
  if (id) {
    const meta = await getProductCatalogMeta();
    if (meta[id]?.locked) data.visible = false;
  }
  // The Arabic fields are saved once their columns exist; until then the product is still saved.
  const arabic = await arabicFieldsFromForm(fd);
  if (id) await db.update(products).set({ ...data, ...arabic }).where(eq(products.id, id));
  else await db.insert(products).values({ ...data, ...arabic });
  revalidatePath("/", "layout");
  redirect("/admin?tab=products&saved=1");
}
export async function duplicateProduct(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super"]);
  const id = Number(fd.get("id"));
  const [source] = await db.select(productColumns).from(products).where(eq(products.id, id)).limit(1);
  if (!source) redirect("/admin?tab=products");
  const { id: _sourceId, ...copy } = source;
  await db.insert(products).values({ ...copy, name: `${source.name} (Copy)`, visible: false, sortOrder: source.sortOrder + 1 });
  revalidatePath("/", "layout");
  redirect("/admin?tab=products&saved=1");
}
export async function deleteProduct(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super"]);
  const id = Number(fd.get("id"));
  await db.delete(products).where(eq(products.id, id));
  try {
    const galleries = await getGalleries();
    delete galleries[id];
    await saveGalleries(galleries);
  } catch {
    /* The product is already deleted. */
  }
  revalidatePath("/", "layout");
  redirect("/admin?tab=products");
}

/** Inline edit from the catalog table and the low-stock monitor: one field of one product. */
async function saveProductVideo(id: number, value: string) {
  const galleries = await getGalleries();
  const videos = (galleries[id] || []).filter((src) => src.startsWith("video:"));
  const images = (galleries[id] || []).filter((src) => !src.startsWith("video:"));
  const url = value.trim();
  if (url && !/^https:\/\//i.test(url)) return;
  galleries[id] = [...images, ...(url ? [`video:${url.slice(0, 500)}`] : [])];
  if (videos.length && !url) galleries[id] = images;
  await saveGalleries(galleries);
}

export async function getProductVideoUrl(id: number) {
  await guard(["super"]);
  const galleries = await getGalleries();
  const entry = (galleries[id] || []).find((src) => src.startsWith("video:"));
  return entry ? entry.slice(6) : "";
}

const PRODUCT_CATALOG_META_ROW = 41;
export type ProductCatalogMeta = { locked?: boolean; barcode?: string };

async function getProductCatalogMeta(): Promise<Record<string, ProductCatalogMeta>> {
  try {
    const [row] = await db.select().from(settings).where(eq(settings.id, PRODUCT_CATALOG_META_ROW));
    if (!row) return {};
    const parsed = JSON.parse(row.data) as { products?: Record<string, ProductCatalogMeta> };
    return parsed?.products && typeof parsed.products === "object" ? parsed.products : {};
  } catch {
    return {};
  }
}

async function saveProductCatalogMeta(map: Record<string, ProductCatalogMeta>) {
  const json = JSON.stringify({ products: map });
  await db
    .insert(settings)
    .values({ id: PRODUCT_CATALOG_META_ROW, data: json })
    .onConflictDoUpdate({ target: settings.id, set: { data: json } });
}

export async function quickEditProduct(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  const field = String(fd.get("field") ?? "");
  const actor = await guard(field === "stock" ? ["super", "warehouse"] : ["super"]);
  const id = Number(fd.get("id"));
  const value = String(fd.get("value") ?? "").trim();
  if (field === "videoUrl") {
    await saveProductVideo(id, value);
    revalidatePath("/", "layout"); revalidatePath("/admin", "page");
    return;
  }
  if (!id) return revalidatePath("/admin", "page");
  const catalogMeta = await getProductCatalogMeta();
  const isLocked = Boolean(catalogMeta[id]?.locked);
  if (isLocked) {
    revalidatePath("/admin", "page");
    return;
  }
  if (["costPrice", "wholesalePrice", "wholesaleMoq"].includes(field)) {
    const map = await getProductEconomics();
    const current = map[id] || {};
    if (field === "wholesaleMoq") current.wholesaleMoq = value === "" ? null : Math.max(0, Math.round(Number(value)));
    else if (field === "costPrice") current.costPrice = value === "" ? null : Math.max(0, Math.round(parseFloat(value) * 100));
    else current.wholesalePrice = value === "" ? null : Math.max(0, Math.round(parseFloat(value) * 100));
    map[id] = current;
    await saveProductEconomics(map);
    await recordAudit(actor.name, `Product ${field}`, `Product #${id}: ${value || "cleared"}`);
    revalidatePath("/admin", "page");
    return;
  }
  const patch: Partial<typeof products.$inferInsert> = {};
  if (field === "price") {
    const price = Math.round(parseFloat(value) * 100);
    if (Number.isFinite(price) && price >= 0) patch.price = price;
  } else if (field === "stock") {
    if (value === "") patch.stock = null;
    else if (Number.isFinite(Number(value))) patch.stock = Math.max(0, Math.round(Number(value)));
  } else if (field === "badge") {
    patch.badge = value.slice(0, 40);
  } else if (field === "visible") {
    patch.visible = value === "true";
  } else if (field === "featured") {
    patch.featured = value === "true";
  }
  if (Object.keys(patch).length) {
    await db.update(products).set(patch).where(eq(products.id, id));
    await recordAudit(actor.name, `Product ${field}`, `Product #${id}: ${value || "cleared"}`);
    revalidatePath("/", "layout");
  }
  revalidatePath("/admin", "page");
}

const listIds = (fd: FormData) => String(fd.get("ids") ?? "").split(",").map(Number).filter(Boolean);

/** Bulk actions on the catalog: show, hide, or give every selected product the same badge. */
export async function bulkProducts(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super"]);
  const ids = listIds(fd);
  const action = String(fd.get("action") ?? "");
  if (ids.length) {
    if (action === "badge") {
      await db.update(products).set({ badge: String(fd.get("badge") ?? "").trim().slice(0, 40) }).where(inArray(products.id, ids));
    } else if (action === "show") {
      const catalogMeta = await getProductCatalogMeta();
      const unlockedIds = ids.filter((id) => !catalogMeta[id]?.locked);
      if (unlockedIds.length) {
        await db.update(products).set({ visible: true }).where(inArray(products.id, unlockedIds));
      }
    } else {
      await db.update(products).set({ visible: false }).where(inArray(products.id, ids));
    }
    revalidatePath("/", "layout");
  }
  revalidatePath("/admin", "page");
}

/** Sets the status of one order ("id") or of many ("ids", comma separated) in one go. */
export async function setOrderStatus(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  const actor = await guard(["super", "warehouse"]);
  const status = String(fd.get("status") ?? "");
  const targets = listIds(fd);
  if (!targets.length && Number(fd.get("id"))) targets.push(Number(fd.get("id")));
  if (STATUS_IDS.includes(status)) {
    const meta = await getOrderMeta();
    const transitions: { id: number; previous?: OrderStatus; courier: string; awb: string; waybill: string; otp: string }[] = [];
    for (const id of targets) {
      const current = meta[id];
      const waybill = current?.waybill || formatGlovaWaybill(id);
      const otp = current?.deliveryOtp || generateCustomerOtp();
      const paymentMethod = current?.payment ?? "cod";
      const awb = current?.awb || waybill;
      transitions.push({ id, previous: current?.status, courier: current?.courier || "Glova Express", awb, waybill, otp });
      meta[id] = {
        ...current,
        status: status as OrderStatus,
        payment: paymentMethod,
        promo: current?.promo ?? "",
        notes: current?.notes ?? [],
        waybill,
        awb,
        deliveryOtp: otp,
        codSettled:
          status === "delivered" && paymentMethod === "cod"
            ? Boolean(current?.codSettled ?? false)
            : (current?.codSettled ?? (paymentMethod === "card")),
      };
    }
    await saveOrderMeta(meta);
    await recordAudit(actor.name, "Order status", `${targets.map((id) => `#${id}`).join(", ")} → ${status}`);
    if (status === "packing" || status === "out") {
      for (const transition of transitions) {
        const readyToShip = status === "packing" || (!!transition.courier && !!transition.awb);
        if (readyToShip && transition.previous !== status) {
          const result = await deliverCustomerNotification(transition.id, status, transition.courier, transition.awb, false, transition.waybill, transition.otp);
          if (!result.ok && result.error) console.error(`Customer ${status} e-mail for #${transition.id}: ${result.error}`);
        }
      }
    }
  }
  revalidatePath("/admin", "page");
  revalidatePath("/deliver", "page");
}

export async function advanceOrderAndNotify(id: number, status: "packing" | "out") {
  // Guest preview: no status write and no customer e-mail.
  if (await isGuestPreviewSession()) return { status: "", at: "", error: "" } as unknown as Awaited<ReturnType<typeof getCustomerNotificationMeta>>;
  const fd = new FormData(); fd.set("id", String(id)); fd.set("status", status);
  await setOrderStatus(fd);
  const meta = await getOrderMeta();
  return {
    status: meta[id]?.customerNotifiedStatus || "",
    at: meta[id]?.customerNotifiedAt || "",
    error: meta[id]?.customerNotifyError || "",
  };
}

export async function addOrderNote(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super", "warehouse"]);
  const id = Number(fd.get("id"));
  const text = String(fd.get("text") ?? "").trim().slice(0, 500);
  if (id && text) {
    const meta = await getOrderMeta();
    meta[id] = { ...meta[id], status: meta[id]?.status ?? "new", payment: meta[id]?.payment ?? "cod", promo: meta[id]?.promo ?? "", notes: [...(meta[id]?.notes ?? []), { text, at: new Date().toISOString() }] };
    await saveOrderMeta(meta);
  }
  revalidatePath("/admin", "page");
}

export async function setLeadStage(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super", "b2b"]);
  const id = Number(fd.get("id"));
  const stage = String(fd.get("stage") ?? "");
  if (id && STAGE_IDS.includes(stage)) {
    const meta = await getLeadMeta();
    meta[id] = { stage: stage as LeadStage, notes: meta[id]?.notes ?? [] };
    await saveLeadMeta(meta);
  }
  revalidatePath("/admin", "page");
}

export async function addLeadNote(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super", "b2b"]);
  const id = Number(fd.get("id"));
  const text = String(fd.get("text") ?? "").trim().slice(0, 500);
  if (id && text) {
    const meta = await getLeadMeta();
    meta[id] = { stage: meta[id]?.stage ?? "new", notes: [...(meta[id]?.notes ?? []), { text, at: new Date().toISOString() }] };
    await saveLeadMeta(meta);
  }
  revalidatePath("/admin", "page");
}

export async function updateEnquiryStatus(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super", "b2b"]);
  const id = Number(fd.get("id"));
  const status = String(fd.get("status") ?? "");
  if (["new", "contacted", "closed"].includes(status)) await db.update(enquiries).set({ status }).where(eq(enquiries.id, id));
  revalidatePath("/admin", "page");
}
export async function deleteEnquiry(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super", "b2b"]);
  const id = Number(fd.get("id"));
  await db.delete(enquiries).where(eq(enquiries.id, id));
  const meta = await getLeadMeta();
  delete meta[id];
  await saveLeadMeta(meta);
  revalidatePath("/admin", "page");
}

/** Creates a promo code, or updates the one whose original code is sent in "original". */
export async function savePromo(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super"]);
  const code = String(fd.get("code") ?? "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);
  const type = fd.get("type") === "fixed" ? "fixed" : "percent";
  const rawValue = Number(fd.get("value"));
  const minOrder = Math.max(0, Math.round((Number(fd.get("minOrder")) || 0) * 100));
  const list = await getPromos();
  const original = String(fd.get("original") ?? "");
  const existing = list.find((promo) => promo.code === (original || code));
  if (code && Number.isFinite(rawValue) && rawValue > 0 && (type === "fixed" || rawValue <= 100)) {
    const promo: Promo = { code, type, value: type === "fixed" ? Math.round(rawValue * 100) : rawValue, minOrder, active: existing?.active ?? true, uses: existing?.uses ?? 0 };
    const next = list.filter((item) => item.code !== code && item.code !== original);
    await savePromos([...next, promo]);
  }
  revalidatePath("/", "layout");
  redirect("/admin?tab=promotions&saved=1");
}
export async function togglePromo(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  const actor = await guard(["super"]);
  const list = await getPromos();
  const promo = list.find((item) => item.code === String(fd.get("code") ?? ""));
  if (promo) {
    promo.active = !promo.active;
    await savePromos(list);
  }
  revalidatePath("/", "layout");
  revalidatePath("/admin", "page");
}
export async function deletePromo(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super"]);
  const code = String(fd.get("code") ?? "");
  await savePromos((await getPromos()).filter((item) => item.code !== code));
  revalidatePath("/", "layout");
  redirect("/admin?tab=promotions");
}

/** Status, tags and note of a newsletter subscriber. */
export async function setSubscriberMeta(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super", "b2b"]);
  const id = Number(fd.get("id"));
  const status = String(fd.get("status") ?? "");
  if (id && ["active", "paused", "unsubscribed"].includes(status)) {
    const meta = await getSubscriberMeta();
    meta[id] = { status: status as "active" | "paused" | "unsubscribed", tags: String(fd.get("tags") ?? "").trim().slice(0, 120), notes: String(fd.get("notes") ?? "").trim().slice(0, 500) };
    await saveSubscriberMeta(meta);
  }
  revalidatePath("/admin", "page");
}

export async function deleteSubscriber(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super", "b2b"]);
  const id = Number(fd.get("id"));
  await db.delete(subscribers).where(eq(subscribers.id, id));
  try {
    const meta = await getSubscriberMeta();
    delete meta[id];
    await saveSubscriberMeta(meta);
  } catch {
    /* The subscriber is already deleted. */
  }
  revalidatePath("/admin", "page");
}

/** Saves the ordered photo list of a product. The first photo becomes the main photo on the cards. */
export async function saveGallery(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super"]);
  const id = Number(fd.get("id"));
  let images: string[] = [];
  try {
    const parsed: unknown = JSON.parse(String(fd.get("images") ?? "[]"));
    if (Array.isArray(parsed)) images = parsed.filter((src): src is string => typeof src === "string" && !!src).map((src) => src.slice(0, 500)).slice(0, 12);
  } catch {
    /* An unreadable list saves as empty. */
  }
  if (id) {
    const galleries = await getGalleries();
    const videos = (galleries[id] || []).filter((src) => src.startsWith("video:"));
    galleries[id] = [...images, ...videos];
    await saveGalleries(galleries);
    if (images[0]) await db.update(products).set({ image: images[0] }).where(eq(products.id, id));
  }
  revalidatePath("/", "layout");
  revalidatePath("/admin", "page");
}

/** Pauses or re-activates one promo code. The wanted state is sent by the button, so a double click cannot undo itself. */
export async function togglePromoAction(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  const actor = await guard(["super"]);
  const code = String(fd.get("code") ?? "");
  const active = fd.get("active") === "true";
  const list = await getPromos();
  const promo = list.find((item) => item.code === code);
  if (promo) {
    promo.active = active;
    await savePromos(list);
    await recordAudit(actor.name, "Promo toggle", `${promo.code}: ${active ? "Active" : "Paused"}`);
  }
  revalidatePath("/", "layout");
  revalidatePath("/admin", "page");
}

/** Sends a sample alert to the saved notification recipient. */
export async function sendTestEmail(): Promise<{ ok: boolean; message: string }> {
  // Guest preview: the sample e-mail is not sent.
  if (await isGuestPreviewSession()) return { ok: true, message: "Preview mode: test alert simulated.", simulated: true } as { ok: boolean; message: string };
  await guard(["super"]);
  return sendTestAlert();
}


export async function staffLogin(fd: FormData) {
  if (!(await openStaffSession(fd.get("username"), fd.get("password")))) redirect("/admin/login?error=1");
  redirect("/admin");
}

export async function setShipment(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  const actor = await guard(["super", "warehouse"]);
  const id = Number(fd.get("id"));
  if (!id) return;
  const meta = await getOrderMeta();
  const previous = meta[id];
  const waybill = previous?.waybill || formatGlovaWaybill(id);
  const deliveryOtp = previous?.deliveryOtp || generateCustomerOtp();
  const courier = String(fd.get("courier") || "In-House Dubai Driver").slice(0, 80);
  const rawAwb = String(fd.get("awb") || "").trim().slice(0, 100);
  const awb = rawAwb || waybill;
  const complete = !!courier && !!awb && previous?.status !== "cancelled" && previous?.status !== "delivered";
  meta[id] = {
    ...previous,
    status: complete ? "out" : previous?.status ?? "new",
    payment: previous?.payment ?? "cod",
    promo: previous?.promo ?? "",
    notes: previous?.notes ?? [],
    courier,
    awb,
    waybill,
    deliveryOtp,
    codSettled: previous?.codSettled ?? ((previous?.payment ?? "cod") === "card"),
  };
  await saveOrderMeta(meta);
  await recordAudit(actor.name, "Shipment", `Order #${id} (${waybill}): ${courier} ${awb}`);
  if (complete && (previous?.status !== "out" || previous?.courier !== courier || previous?.awb !== awb || !previous?.customerNotifiedAt || previous?.customerNotifyError)) {
    await deliverCustomerNotification(id, "out", courier, awb, previous?.courier !== courier || previous?.awb !== awb, waybill, deliveryOtp);
  }
  revalidatePath("/admin", "page");
  revalidatePath("/deliver", "page");
}

export async function createStaff(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  const actor = await guard(["super"]);
  const role = String(fd.get("role")) as AdminRole;
  if (!["super", "warehouse", "b2b", "guest"].includes(role)) return;
  const name = String(fd.get("name") || "").trim().slice(0, 100);
  const email = String(fd.get("email") || "").trim().toLowerCase().slice(0, 180);
  const password = String(fd.get("password") || "");
  if (name && /^\S+@\S+\.\S+$/.test(email) && password.length >= 10) {
    await saveStaffAccount({ name, email, password, role });
    await recordAudit(actor.name, "Team create", `${name} (${role})`);
  }
  revalidatePath("/admin", "page");
  redirect("/admin?tab=settings&saved=1");
}
export async function toggleStaff(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  const actor = await guard(["super"]);
  const id = String(fd.get("id") || "");
  await setStaffActive(id, fd.get("active") === "true");
  await recordAudit(actor.name, "Team toggle", id);
  revalidatePath("/admin", "page");
}
export async function deleteStaff(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  const actor = await guard(["super"]);
  const id = String(fd.get("id") || "");
  await removeStaffAccount(id);
  await recordAudit(actor.name, "Team remove", id);
  revalidatePath("/admin", "page");
}


/* ------------------------------------------------------ full WMS ↔ Catalog two-way sync actions */
type StoredWarehouseBatch = WarehouseBatch & { hidden?: boolean };

const nonNegative = (value: FormDataEntryValue | null, fallback = 0) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.round(number)) : fallback;
};
const cleanStoredBarcode = (value: string) => value.trim().replace(/^\s*GLV-/i, "").replace(/[\s-]+/g, "").trim();
const cleanStoredImageUrl = (value: string) => value.replace(/#wms-(?:hidden|active)$/i, "").trim();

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

const barcodeKey = (value: string) => normalizeBarcode(value);
const newBatchId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

function isStoredBatchHidden(batch: StoredWarehouseBatch | undefined): boolean {
  if (!batch) return false;
  if (typeof batch.hidden === "boolean") return batch.hidden;
  return /#wms-hidden$/i.test(batch.image || "");
}

function isBatchLinkedToProduct(
  batch: StoredWarehouseBatch,
  product: { id: number; name: string; brand: string },
  metaBarcode?: string,
): boolean {
  if (batch.productId > 0 && batch.productId === product.id) return true;
  if (metaBarcode && barcodesMatch(batch.barcode, metaBarcode)) return true;
  if (barcodesMatch(batch.barcode, String(product.id))) return true;
  return false;
}

/**
 * Reconciles `products.stock` in PostgreSQL for every product linked to warehouse batches
 * (by `productId` or normalized `barcode`), summing ONLY active (`!hidden`) warehouse units.
 * Also handles `forceZeroProductIds` when the last batch of a product is deleted.
 */
async function syncLinkedProductsStockFromWarehouse(
  batches: StoredWarehouseBatch[],
  forceRecalcProductIds: number[] = [],
): Promise<{
  syncedStocks: Record<number, number>;
  meta: Record<string, ProductCatalogMeta>;
  storeProducts: Awaited<ReturnType<typeof getAllProducts>>;
}> {
  const [storeProducts, meta] = await Promise.all([getAllProducts(), getProductCatalogMeta()]);
  const syncedStocks: Record<number, number> = {};
  let metaDirty = false;
  let batchesDirty = false;

  const forcedSet = new Set(forceRecalcProductIds.filter((id) => id > 0));

  for (const product of storeProducts) {
    const productMeta = meta[product.id] || {};
    const linkedBatches = batches.filter((batch) =>
      isBatchLinkedToProduct(batch, product, productMeta.barcode),
    );

    if (linkedBatches.length > 0) {
      for (const batch of linkedBatches) {
        if (!batch.productId) {
          batch.productId = product.id;
          batchesDirty = true;
        }
        const cleanedBatchCode = cleanStoredBarcode(batch.barcode);
        if (
          cleanedBatchCode &&
          cleanedBatchCode !== String(product.id) &&
          !productMeta.barcode
        ) {
          meta[product.id] = { ...productMeta, barcode: cleanedBatchCode };
          productMeta.barcode = cleanedBatchCode;
          metaDirty = true;
        }
      }

      const activeUnits = linkedBatches
        .filter((batch) => !isStoredBatchHidden(batch))
        .reduce((sum, batch) => sum + warehouseUnits(batch), 0);

      syncedStocks[product.id] = activeUnits;
      if (product.stock !== activeUnits) {
        product.stock = activeUnits;
        await db.update(products).set({ stock: activeUnits }).where(eq(products.id, product.id));
      }
    } else if (forcedSet.has(product.id)) {
      syncedStocks[product.id] = 0;
      if (product.stock !== 0) {
        product.stock = 0;
        await db.update(products).set({ stock: 0 }).where(eq(products.id, product.id));
      }
    }
  }

  if (metaDirty) await saveProductCatalogMeta(meta);
  if (batchesDirty) await saveWarehouseBatches(batches);

  return { syncedStocks, meta, storeProducts };
}

function countUnlockedLowStock(
  storeProducts: { id: number; stock: number | null }[],
  meta: Record<string, ProductCatalogMeta>,
  syncedStocks: Record<number, number>,
): number {
  let count = 0;
  for (const product of storeProducts) {
    if (meta[product.id]?.locked) continue;
    const effectiveStock = product.id in syncedStocks ? syncedStocks[product.id] : product.stock;
    if (effectiveStock !== null && effectiveStock <= 10) {
      count += 1;
    }
  }
  return count;
}

export async function getActiveLowStockCount(): Promise<{ count: number }> {
  await guard(["super", "warehouse", "b2b"]);
  const rawBatches = (await getWarehouseBatches()) as StoredWarehouseBatch[];
  const { syncedStocks, meta, storeProducts } = await syncLinkedProductsStockFromWarehouse(rawBatches);
  return { count: countUnlockedLowStock(storeProducts, meta, syncedStocks) };
}

export type UnlinkedWarehouseBatchView = {
  id: string;
  title: string;
  barcode: string;
  image: string;
  boxes: number;
  unitsPerBox: number;
  looseUnits: number;
  totalUnits: number;
  costPrice: number | null;
  expiry: string;
};

export type LiveWarehouseBatch = WarehouseBatch & { hidden?: boolean; imageUrl?: string };

/**
 * ROOT-CAUSE FIX for stale warehouse data: reads the newest batches straight from the operations store on
 * every call (no page-prop cache), so newly scanned/added parcels show up immediately in
 * `WholesaleCatalog` and in the `Pull from Warehouse` modal.
 */
export async function fetchLiveWarehouseBatchesAction(): Promise<{ batches: LiveWarehouseBatch[]; fetchedAt: string }> {
  await guard(["super", "warehouse", "b2b"]);
  const raw = (await getWarehouseBatches()) as LiveWarehouseBatch[];
  return { batches: raw, fetchedAt: new Date().toISOString() };
}

export async function getProductsWarehouseSyncState(): Promise<{
  meta: Record<number, ProductCatalogMeta>;
  syncedStocks: Record<number, number>;
  unlinkedBatches: UnlinkedWarehouseBatchView[];
  activeLowStockCount: number;
}> {
  await guard(["super", "warehouse", "b2b"]);
  const rawBatches = (await getWarehouseBatches()) as StoredWarehouseBatch[];
  const { syncedStocks, meta, storeProducts } = await syncLinkedProductsStockFromWarehouse(rawBatches);

  const productIds = new Set(storeProducts.map((p) => p.id));
  const lowerProductNames = new Set(
    storeProducts.flatMap((p) => {
      const base = p.name.trim().toLowerCase();
      const withBrand = p.brand.trim() ? `${p.brand.trim()} · ${p.name.trim()}`.toLowerCase() : "";
      return [base, withBrand].filter(Boolean);
    }),
  );

  const unlinkedBatches: UnlinkedWarehouseBatchView[] = [];
  for (const batch of rawBatches) {
    if (isStoredBatchHidden(batch)) continue;
    const alreadyById = batch.productId > 0 && productIds.has(batch.productId);
    const alreadyByCode = storeProducts.some((product) =>
      isBatchLinkedToProduct(batch, product, meta[product.id]?.barcode),
    );
    const batchTitleLower = batch.title.trim().toLowerCase();
    const alreadyByTitle = Boolean(batchTitleLower) && lowerProductNames.has(batchTitleLower);

    if (alreadyById || alreadyByCode || alreadyByTitle) continue;

    unlinkedBatches.push({
      id: batch.id,
      title: batch.title || "Untitled warehouse item",
      barcode: cleanStoredBarcode(batch.barcode),
      image: cleanStoredImageUrl(batch.image || ""),
      boxes: batch.boxes,
      unitsPerBox: batch.unitsPerBox,
      looseUnits: batch.looseUnits,
      totalUnits: warehouseUnits(batch),
      costPrice: batch.costPrice,
      expiry: batch.expiry,
    });
  }

  const numericMeta: Record<number, ProductCatalogMeta> = {};
  for (const [key, val] of Object.entries(meta)) {
    const numId = Number(key);
    if (Number.isFinite(numId) && numId > 0) numericMeta[numId] = val;
  }

  return {
    meta: numericMeta,
    syncedStocks,
    unlinkedBatches,
    activeLowStockCount: countUnlockedLowStock(storeProducts, meta, syncedStocks),
  };
}

export type ProductInventoryInsight = {
  soldUnits30: number;
  soldRevenue30: number;
  reserved: number;
  carton: number;
  available: number | null;
  costPrice: number | null;
  wholesalePrice: number | null;
  warehouseLinked: boolean;
};

/**
 * One roll-up for the Amazon-style Manage All Inventory grid: 30-day sales & units from real orders,
 * units reserved inside open New/Confirmed/Packing orders, carton pack size from active warehouse
 * batches, live available stock, and the cost/B2B prices needed for the net margin read-out.
 */
export async function getProductInventoryInsights(): Promise<{ products: Record<number, ProductInventoryInsight>; generatedAt: string }> {
  await guard(["super", "warehouse", "b2b"]);
  const rawBatches = (await getWarehouseBatches()) as StoredWarehouseBatch[];
  const [linked, orderRows, economics] = await Promise.all([
    syncLinkedProductsStockFromWarehouse(rawBatches),
    db.select().from(orders),
    getProductEconomics(),
  ]);
  const orderMeta = await ensureOrdersWaybillAndOtp(orderRows);
  const stats = productInventoryStats(orderRows, orderMeta, 30);

  const barcodeToProductId: Record<string, number> = {};
  for (const [id, entry] of Object.entries(linked.meta)) {
    const code = normalizeWaybillCode(entry?.barcode || "");
    if (code) barcodeToProductId[code] = Number(id);
  }
  const cartons = cartonPackByProduct(rawBatches, barcodeToProductId);

  const products: Record<number, ProductInventoryInsight> = {};
  for (const product of linked.storeProducts) {
    const stat = stats[product.id];
    const eco = economics[product.id];
    const available = product.id in linked.syncedStocks ? linked.syncedStocks[product.id] : product.stock;
    products[product.id] = {
      soldUnits30: stat?.soldUnits ?? 0,
      soldRevenue30: stat?.soldRevenue ?? 0,
      reserved: stat?.reserved ?? 0,
      carton: cartons[product.id] ?? 0,
      available: typeof available === "number" ? available : null,
      costPrice: eco?.costPrice ?? null,
      wholesalePrice: eco?.wholesalePrice ?? null,
      warehouseLinked: product.id in linked.syncedStocks,
    };
  }
  return { products, generatedAt: new Date().toISOString() };
}

export async function toggleProductLock(
  productId: number,
  explicitLocked?: boolean,
): Promise<{ locked: boolean; visible: boolean; activeLowStockCount: number }> {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<{ locked: boolean; visible: boolean; activeLowStockCount: number }>;
  const actor = await guard(["super", "warehouse"]);
  if (!productId) return { locked: false, visible: false, activeLowStockCount: 0 };

  const meta = await getProductCatalogMeta();
  const currentLocked = Boolean(meta[productId]?.locked);
  const nextLocked = typeof explicitLocked === "boolean" ? explicitLocked : !currentLocked;
  meta[productId] = { ...meta[productId], locked: nextLocked };
  await saveProductCatalogMeta(meta);

  let currentVisible = false;
  if (nextLocked) {
    await db.update(products).set({ visible: false }).where(eq(products.id, productId));
    currentVisible = false;
  } else {
    const [row] = await db.select({ visible: products.visible }).from(products).where(eq(products.id, productId)).limit(1);
    currentVisible = Boolean(row?.visible);
  }

  await recordAudit(actor.name, nextLocked ? "Product lock" : "Product unlock", `Product #${productId}`);
  const rawBatches = (await getWarehouseBatches()) as StoredWarehouseBatch[];
  const { syncedStocks, storeProducts } = await syncLinkedProductsStockFromWarehouse(rawBatches);

  revalidatePath("/", "layout");
  revalidatePath("/admin", "page");

  return {
    locked: nextLocked,
    visible: currentVisible,
    activeLowStockCount: countUnlockedLowStock(storeProducts, meta, syncedStocks),
  };
}

function splitBrandAndTitle(rawTitle: string): { brand: string; title: string } {
  const trimmed = rawTitle.trim();
  if (trimmed.includes(" · ")) {
    const [first, ...rest] = trimmed.split(" · ");
    const candidateBrand = first.trim();
    const remainder = rest.join(" · ").trim();
    if (candidateBrand && remainder) {
      return { brand: candidateBrand, title: trimmed };
    }
  }
  return { brand: "", title: trimmed || "Warehouse Product" };
}

export async function publishWarehouseBatchesToCatalog(
  batchIds: string[],
): Promise<{ createdCount: number; activeLowStockCount: number }> {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<{ createdCount: number; activeLowStockCount: number }>;
  const actor = await guard(["super", "warehouse"]);
  const wantedIds = new Set(batchIds.map((id) => String(id).trim()).filter(Boolean));
  if (wantedIds.size === 0) {
    const { count } = await getActiveLowStockCount();
    return { createdCount: 0, activeLowStockCount: count };
  }

  const [rawBatches, storeProducts, economics, meta] = await Promise.all([
    getWarehouseBatches() as Promise<StoredWarehouseBatch[]>,
    getAllProducts(),
    getProductEconomics(),
    getProductCatalogMeta(),
  ]);

  const productIds = new Set(storeProducts.map((p) => p.id));
  const selectedBatches = rawBatches.filter(
    (batch) => wantedIds.has(batch.id) && !isStoredBatchHidden(batch) && !(batch.productId > 0 && productIds.has(batch.productId)),
  );

  // Group selected batches by normalized barcode (or batch.id if no barcode) so multi-lot selections create 1 clean product
  const groups = new Map<string, StoredWarehouseBatch[]>();
  for (const batch of selectedBatches) {
    const norm = normalizeBarcode(batch.barcode);
    const groupKey = norm ? `code:${norm}` : `id:${batch.id}`;
    // Also gather any other active unlinked batches sharing the exact same normalized barcode so total warehouse stock matches
    const matchingPeers = norm
      ? rawBatches.filter(
          (candidate) =>
            !isStoredBatchHidden(candidate) &&
            !(candidate.productId > 0 && productIds.has(candidate.productId)) &&
            barcodesMatch(candidate.barcode, batch.barcode),
        )
      : [batch];
    if (!groups.has(groupKey)) {
      groups.set(groupKey, matchingPeers);
    }
  }

  let createdCount = 0;
  for (const [, batchGroup] of groups) {
    const primary = batchGroup[0];
    if (!primary) continue;
    const cleanCode = cleanStoredBarcode(primary.barcode);
    // Skip if already linked to an existing product by barcode
    const existingProduct = storeProducts.find((p) => isBatchLinkedToProduct(primary, p, meta[p.id]?.barcode));
    if (existingProduct) {
      for (const b of batchGroup) b.productId = existingProduct.id;
      continue;
    }

    const { brand, title } = splitBrandAndTitle(primary.title);
    const cleanImg = cleanStoredImageUrl(primary.image || "");
    const totalActiveUnits = batchGroup
      .filter((b) => !isStoredBatchHidden(b))
      .reduce((sum, b) => sum + warehouseUnits(b), 0);
    const costFils = primary.costPrice ?? null;

    const [inserted] = await db
      .insert(products)
      .values({
        brand,
        name: title.slice(0, 240),
        size: "",
        category: "General",
        description: title,
        price: costFils ?? 0,
        image: cleanImg,
        lifestyleImage: "",
        rating: 4.8,
        visible: true,
        featured: false,
        stock: totalActiveUnits,
        badge: "",
        sortOrder: 0,
      })
      .returning({ id: products.id });

    if (inserted?.id) {
      createdCount += 1;
      productIds.add(inserted.id);
      for (const b of rawBatches) {
        if (batchGroup.some((member) => member.id === b.id) || (cleanCode && barcodesMatch(b.barcode, cleanCode))) {
          b.productId = inserted.id;
        }
      }
      if (costFils !== null) {
        economics[inserted.id] = { ...economics[inserted.id], costPrice: costFils };
      }
      meta[inserted.id] = {
        ...meta[inserted.id],
        locked: false,
        barcode: cleanCode || String(inserted.id),
      };
      await recordAudit(actor.name, "Publish from Warehouse", `${title} (#${inserted.id}, stock ${totalActiveUnits})`);
    }
  }

  await Promise.all([
    saveWarehouseBatches(rawBatches),
    saveProductEconomics(economics),
    saveProductCatalogMeta(meta),
  ]);

  const { syncedStocks, storeProducts: refreshedProducts } = await syncLinkedProductsStockFromWarehouse(rawBatches);

  revalidatePath("/", "layout");
  revalidatePath("/admin", "page");

  return {
    createdCount,
    activeLowStockCount: countUnlockedLowStock(refreshedProducts, meta, syncedStocks),
  };
}

export async function saveWarehouseBatch(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super", "warehouse"]);
  const batches = (await getWarehouseBatches()) as StoredWarehouseBatch[];
  const id = String(fd.get("batchId") || newBatchId());
  const afterBatchId = String(fd.get("afterBatchId") || "");
  const productId = nonNegative(fd.get("productId"));
  const previous = batches.find((batch) => batch.id === id);
  const rawBarcode = cleanStoredBarcode(String(fd.get("barcode") ?? ""));
  const rawImage = String(fd.get("image") || previous?.image || "");
  const hidden = fd.has("hidden")
    ? fd.get("hidden") === "true"
    : /#wms-hidden$/i.test(rawImage)
      ? true
      : /#wms-active$/i.test(rawImage)
        ? false
        : isStoredBatchHidden(previous);
  const cleanImg = cleanStoredImageUrl(rawImage);

  const batch: StoredWarehouseBatch = {
    id,
    productId,
    barcode: (rawBarcode || cleanStoredBarcode(previous?.barcode || "") || (productId ? String(productId) : newBatchId())).slice(0, 100),
    title: String(fd.get("title") || previous?.title || "Untitled product").slice(0, 240),
    image: cleanImg,
    boxes: nonNegative(fd.get("boxes")),
    unitsPerBox: Math.max(1, nonNegative(fd.get("unitsPerBox"), 1)),
    looseUnits: nonNegative(fd.get("looseUnits")),
    expiry: String(fd.get("expiry") || "").slice(0, 10),
    costPrice: String(fd.get("costPrice") || "") === "" ? null : Math.max(0, Math.round(Number(fd.get("costPrice")) * 100)),
    hidden,
  };
  let next: StoredWarehouseBatch[];
  if (previous) {
    next = batches.map((item) => (item.id === id ? batch : item));
  } else if (afterBatchId) {
    const idx = batches.findIndex((item) => item.id === afterBatchId);
    next = [...batches];
    if (idx >= 0) next.splice(idx + 1, 0, batch);
    else next.push(batch);
  } else {
    next = [...batches, batch];
  }
  await saveWarehouseBatches(next);

  const forceIds = previous?.productId && previous.productId !== batch.productId ? [previous.productId] : [];
  await syncLinkedProductsStockFromWarehouse(next, forceIds);

  const linkedProductId = batch.productId;
  if (linkedProductId) {
    const economics = await getProductEconomics();
    economics[linkedProductId] = { ...economics[linkedProductId], costPrice: batch.costPrice };
    await saveProductEconomics(economics);
  }
  revalidatePath("/", "layout"); revalidatePath("/admin", "page");
}

export async function duplicateWarehouseBatch(sourceId: string, preferredId?: string): Promise<{ batch: WarehouseBatch | null; batches: WarehouseBatch[] }> {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<{ batch: WarehouseBatch | null; batches: WarehouseBatch[] }>;
  await guard(["super", "warehouse"]);
  const batches = (await getWarehouseBatches()) as StoredWarehouseBatch[];
  const sourceIndex = batches.findIndex((item) => item.id === sourceId);
  if (sourceIndex < 0) return { batch: null, batches };
  const source = batches[sourceIndex];
  const cloneId = preferredId && !batches.some((item) => item.id === preferredId) ? preferredId : newBatchId();
  const clone: StoredWarehouseBatch = {
    id: cloneId,
    productId: source.productId,
    barcode: cleanStoredBarcode(source.barcode) || (source.productId ? String(source.productId) : cloneId),
    title: source.title,
    image: cleanStoredImageUrl(source.image || ""),
    boxes: 0,
    unitsPerBox: Math.max(1, source.unitsPerBox || 1),
    looseUnits: 0,
    expiry: "",
    costPrice: source.costPrice,
    hidden: false,
  };
  const next = [...batches];
  next.splice(sourceIndex + 1, 0, clone);
  await saveWarehouseBatches(next);
  await syncLinkedProductsStockFromWarehouse(next);
  revalidatePath("/", "layout"); revalidatePath("/admin", "page");
  return { batch: clone, batches: next };
}

export async function deleteWarehouseBatch(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super", "warehouse"]);
  const id = String(fd.get("batchId") || "");
  const batches = (await getWarehouseBatches()) as StoredWarehouseBatch[];
  const previous = batches.find((batch) => batch.id === id);
  const next = batches.filter((batch) => batch.id !== id);
  await saveWarehouseBatches(next);
  const forceIds = previous?.productId ? [previous.productId] : [];
  await syncLinkedProductsStockFromWarehouse(next, forceIds);
  revalidatePath("/", "layout"); revalidatePath("/admin", "page");
}

export async function pullWarehouseProducts(): Promise<{ added: number; synced: number; total: number; batches: WarehouseBatch[] }> {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<{ added: number; synced: number; total: number; batches: WarehouseBatch[] }>;
  await guard(["super", "warehouse"]);
  const [storeProducts, rawBatches, economics, meta] = await Promise.all([
    getAllProducts(),
    getWarehouseBatches() as Promise<StoredWarehouseBatch[]>,
    getProductEconomics(),
    getProductCatalogMeta(),
  ]);
  const batches: StoredWarehouseBatch[] = rawBatches.map((batch) => ({
    ...batch,
    barcode: cleanStoredBarcode(batch.barcode),
    image: cleanStoredImageUrl(batch.image || ""),
    hidden: isStoredBatchHidden(batch),
  }));
  const byProductId = new Map<number, StoredWarehouseBatch[]>();
  for (const batch of batches) {
    if (!batch.productId) continue;
    const group = byProductId.get(batch.productId) ?? [];
    group.push(batch);
    byProductId.set(batch.productId, group);
  }
  let added = 0;
  let synced = 0;
  for (const product of storeProducts) {
    const existingGroup = byProductId.get(product.id);
    if (existingGroup && existingGroup.length > 0) {
      for (const batch of existingGroup) {
        if (!batch.image && product.image) batch.image = product.image;
        if (!batch.title && product.name) batch.title = product.name;
        if (batch.costPrice === null && economics[product.id]?.costPrice != null) {
          batch.costPrice = economics[product.id]?.costPrice ?? null;
        }
      }
      synced += 1;
      continue;
    }
    batches.push({
      id: newBatchId(),
      productId: product.id,
      barcode: meta[product.id]?.barcode || String(product.id),
      title: product.name,
      image: product.image,
      boxes: 0,
      unitsPerBox: 1,
      looseUnits: product.stock ?? 0,
      expiry: "",
      costPrice: economics[product.id]?.costPrice ?? null,
      hidden: false,
    });
    added += 1;
  }
  await saveWarehouseBatches(batches);
  await syncLinkedProductsStockFromWarehouse(batches);
  revalidatePath("/", "layout"); revalidatePath("/admin", "page");
  return { added, synced, total: storeProducts.length, batches };
}

export async function quickWarehouseAdd(fd: FormData) {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<void>;
  await guard(["super", "warehouse"]);
  const batches = (await getWarehouseBatches()) as StoredWarehouseBatch[];
  const barcode = cleanStoredBarcode(String(fd.get("barcode") || ""));
  const title = String(fd.get("title") || "").trim();
  const boxes = nonNegative(fd.get("boxes"));
  const unitsPerBox = Math.max(1, nonNegative(fd.get("unitsPerBox"), 1));
  const looseUnits = nonNegative(fd.get("looseUnits"));
  const units = boxes * unitsPerBox + looseUnits;
  const productId = nonNegative(fd.get("productId"));
  const existing = batches.find((batch) => Boolean(barcodeKey(barcode)) && barcodesMatch(batch.barcode, barcode));
  if (existing) {
    existing.hidden = false;
    existing.looseUnits += units;
    if (title) existing.title = title;
  } else {
    const product = productId ? (await getAllProducts()).find((item) => item.id === productId) : undefined;
    batches.push({
      id: newBatchId(),
      productId,
      barcode: barcode || (productId ? String(productId) : newBatchId()),
      title: title || product?.name || "New warehouse item",
      image: product?.image || "",
      boxes,
      unitsPerBox,
      looseUnits,
      expiry: String(fd.get("expiry") || ""),
      costPrice: String(fd.get("costPrice") || "") === "" ? (product ? (await getProductEconomics())[productId]?.costPrice ?? null : null) : Math.max(0, Math.round(Number(fd.get("costPrice")) * 100)),
      hidden: false,
    });
  }
  await saveWarehouseBatches(batches);
  await syncLinkedProductsStockFromWarehouse(batches);
  revalidatePath("/", "layout"); revalidatePath("/admin", "page");
}

type InvoiceRow = { barcode: string; title: string; boxes: number; unitsPerBox: number; looseUnits: number; costPrice: number | null; expiry: string };
function parseSupplierText(text: string): InvoiceRow[] {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return [];
  const split = (line: string) => line.split(/	|\||;|,/).map((cell) => cell.trim().replace(/^"|"$/g, ""));
  const first = split(lines[0]).map((cell) => cell.toLowerCase().replace(/[^a-z]/g, ""));
  const hasHeader = first.some((cell) => ["barcode", "sku", "product", "productname", "name", "cost", "expiry", "boxes"].includes(cell));
  const find = (names: string[]) => first.findIndex((cell) => names.includes(cell));
  const indexes = hasHeader ? {
    barcode: find(["barcode", "sku", "code", "itemcode"]), title: find(["product", "productname", "name", "title", "description"]),
    boxes: find(["boxes", "box", "qty", "quantity", "units"]), unitsPerBox: find(["unitsperbox", "packsize", "perbox"]),
    looseUnits: find(["loose", "looseunits", "unitsingle"]), costPrice: find(["cost", "costprice", "price", "unitcost"]), expiry: find(["expiry", "expirydate", "expiration", "exp"]),
  } : { barcode: 0, title: 1, boxes: 2, unitsPerBox: -1, looseUnits: -1, costPrice: 3, expiry: 4 };
  return lines.slice(hasHeader ? 1 : 0).map((line) => {
    const cells = split(line); const get = (index: number) => index >= 0 ? cells[index] || "" : "";
    return {
      barcode: get(indexes.barcode), title: get(indexes.title), boxes: nonNegative(get(indexes.boxes)),
      unitsPerBox: Math.max(1, nonNegative(get(indexes.unitsPerBox), 1)), looseUnits: nonNegative(get(indexes.looseUnits)),
      costPrice: get(indexes.costPrice) ? Math.round(Number(get(indexes.costPrice).replace(/[^0-9.]/g, "")) * 100) || 0 : null,
      expiry: get(indexes.expiry).slice(0, 10),
    };
  }).filter((row) => row.barcode || row.title);
}

export async function importSupplierInvoice(fd: FormData): Promise<{ created: number; updated: number; total: number; batches: WarehouseBatch[] }> {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<{ created: number; updated: number; total: number; batches: WarehouseBatch[] }>;
  await guard(["super", "warehouse"]);
  const text = String(fd.get("invoiceText") || "").slice(0, 250000);
  const rows = parseSupplierText(text);
  const [rawBatches, storeProducts, economics, meta] = await Promise.all([
    getWarehouseBatches() as Promise<StoredWarehouseBatch[]>,
    getAllProducts(),
    getProductEconomics(),
    getProductCatalogMeta(),
  ]);
  const batches: StoredWarehouseBatch[] = rawBatches.map((batch) => ({
    ...batch,
    barcode: cleanStoredBarcode(batch.barcode),
    image: cleanStoredImageUrl(batch.image || ""),
    hidden: isStoredBatchHidden(batch),
  }));
  let created = 0; let updated = 0;
  for (const row of rows) {
    const cleanedRowBarcode = cleanStoredBarcode(row.barcode);
    const key = barcodeKey(cleanedRowBarcode);
    const existing = batches.find((batch) => Boolean(key) && barcodesMatch(batch.barcode, cleanedRowBarcode));
    const product = storeProducts.find(
      (item) =>
        (Boolean(key) && (barcodesMatch(cleanedRowBarcode, String(item.id)) || (meta[item.id]?.barcode && barcodesMatch(cleanedRowBarcode, meta[item.id]!.barcode!)))) ||
        (row.title && item.name.toLowerCase() === row.title.toLowerCase()),
    );
    if (existing) {
      existing.hidden = false;
      existing.looseUnits += row.boxes * row.unitsPerBox + row.looseUnits;
      if (row.costPrice !== null) existing.costPrice = row.costPrice;
      if (row.expiry) existing.expiry = row.expiry;
      if (row.title) existing.title = row.title;
      if (!existing.image && product?.image) existing.image = product.image;
      if (!existing.productId && product?.id) existing.productId = product.id;
      updated++;
    } else {
      const productId = product?.id ?? 0;
      batches.push({
        id: newBatchId(),
        productId,
        barcode: cleanedRowBarcode || (product ? meta[product.id]?.barcode || String(product.id) : newBatchId()),
        title: row.title || product?.name || "Supplier item",
        image: product?.image || "",
        boxes: row.boxes,
        unitsPerBox: row.unitsPerBox,
        looseUnits: row.looseUnits,
        expiry: row.expiry,
        costPrice: row.costPrice ?? (productId ? economics[productId]?.costPrice ?? null : null),
        hidden: false,
      });
      created++;
    }
  }
  await saveWarehouseBatches(batches);
  await syncLinkedProductsStockFromWarehouse(batches);
  revalidatePath("/", "layout"); revalidatePath("/admin", "page");
  return { created, updated, total: rows.length, batches };
}

/* ------------------------------------------------------ B2B Wholesale Rate Card sync & persistence */
const WHOLESALE_RATE_META_ROW = 42;
export type WholesaleAvailabilityMode = "auto" | "available" | "limited" | "on_request";

export type WholesaleRateMeta = {
  b2bPrice?: number | null;
  moqBoxes?: number;
  unitsPerBox?: number;
  availabilityMode?: WholesaleAvailabilityMode;
  limitedQty?: number | null;
  expiryOverride?: string;
};

export type WholesaleSyncedItemState = {
  productId: number;
  barcode: string;
  image: string;
  locked: boolean;
  warehouseLinked: boolean;
  activeWarehouseUnits: number;
  unitsPerBox: number;
  moqBoxes: number;
  costPrice: number | null;
  b2bPrice: number | null;
  expiry: string;
  availabilityMode: WholesaleAvailabilityMode;
  limitedQty: number | null;
};

async function getWholesaleRateMetaMap(): Promise<Record<string, WholesaleRateMeta>> {
  try {
    const [row] = await db.select().from(settings).where(eq(settings.id, WHOLESALE_RATE_META_ROW));
    if (!row) return {};
    const parsed = JSON.parse(row.data) as { items?: Record<string, WholesaleRateMeta> };
    return parsed?.items && typeof parsed.items === "object" ? parsed.items : {};
  } catch {
    return {};
  }
}

async function saveWholesaleRateMetaMap(map: Record<string, WholesaleRateMeta>) {
  const json = JSON.stringify({ items: map });
  await db
    .insert(settings)
    .values({ id: WHOLESALE_RATE_META_ROW, data: json })
    .onConflictDoUpdate({ target: settings.id, set: { data: json } });
}

const compactTitleKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff\uac00-\ud7af]+/g, "");

function extractBatchImage(batch: (StoredWarehouseBatch & { imageUrl?: string }) | undefined): string {
  if (!batch) return "";
  return cleanStoredImageUrl(batch.image || batch.imageUrl || "");
}

function findBatchesForWholesaleProduct(
  batches: StoredWarehouseBatch[],
  product: { id: number; name: string; brand: string },
  metaBarcode?: string,
): StoredWarehouseBatch[] {
  const direct = batches.filter((batch) => isBatchLinkedToProduct(batch, product, metaBarcode));
  if (direct.length > 0) return direct;
  const keyName = compactTitleKey(product.name);
  const keyBranded = product.brand.trim() ? compactTitleKey(`${product.brand} ${product.name}`) : "";
  return batches.filter((batch) => {
    const btKey = compactTitleKey(batch.title || "");
    if (!btKey) return false;
    return btKey === keyName || (Boolean(keyBranded) && btKey === keyBranded);
  });
}

export async function getWholesaleRateCardState(): Promise<Record<number, WholesaleSyncedItemState>> {
  await guard(["super", "b2b", "warehouse"]);
  // Guest preview: the internal cost price is stripped before it ever leaves the server, so no
  // consumer of this state (Wholesale Catalog, CRM, Products Manager) can render it.
  if (await isGuestPreviewSession()) return {};
  const [storeProducts, rawBatches, economics, catalogMeta, wholesaleMeta, galleries] = await Promise.all([
    getAllProducts(),
    getWarehouseBatches() as Promise<StoredWarehouseBatch[]>,
    getProductEconomics(),
    getProductCatalogMeta(),
    getWholesaleRateMetaMap(),
    getGalleries(),
  ]);

  const result: Record<number, WholesaleSyncedItemState> = {};

  for (const product of storeProducts) {
    const cMeta = catalogMeta[product.id] || {};
    const wMeta = wholesaleMeta[product.id] || {};
    const econ = economics[product.id] || {};
    const linkedBatches = findBatchesForWholesaleProduct(rawBatches, product, cMeta.barcode);
    const activeBatches = linkedBatches.filter((b) => !isStoredBatchHidden(b));
    const warehouseLinked = linkedBatches.length > 0;

    const galleryPhoto = (galleries[product.id] || []).find(
      (src) => typeof src === "string" && Boolean(src.trim()) && !src.startsWith("video:"),
    );
    const activeBatchImage = activeBatches.map((b) => extractBatchImage(b)).find(Boolean) || "";
    const anyBatchImage = linkedBatches.map((b) => extractBatchImage(b)).find(Boolean) || "";
    const resolvedImage =
      cleanStoredImageUrl(product.image || "") ||
      cleanStoredImageUrl(galleryPhoto || "") ||
      activeBatchImage ||
      anyBatchImage;

    const activeWarehouseUnits = warehouseLinked
      ? activeBatches.reduce((sum, b) => sum + warehouseUnits(b), 0)
      : Math.max(0, product.stock ?? 0);

    // FEFO: pick earliest valid expiry date from active warehouse batches
    const sortedExpiries = activeBatches
      .map((b) => (b.expiry || "").trim())
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
    const warehouseExpiry =
      sortedExpiries[0] ||
      linkedBatches.map((b) => (b.expiry || "").trim()).find(Boolean) ||
      "";

    const batchWithCost =
      activeBatches.find((b) => b.costPrice != null) ??
      linkedBatches.find((b) => b.costPrice != null);
    const syncedCost = batchWithCost?.costPrice ?? econ.costPrice ?? null;

    const batchUnitsPerBox =
      activeBatches.find((b) => b.unitsPerBox > 1)?.unitsPerBox ??
      activeBatches[0]?.unitsPerBox ??
      linkedBatches[0]?.unitsPerBox;
    const unitsPerBox = Math.max(
      1,
      batchUnitsPerBox ?? wMeta.unitsPerBox ?? (econ.wholesaleMoq && econ.wholesaleMoq > 0 ? econ.wholesaleMoq : 1),
    );
    const moqBoxes = Math.max(1, wMeta.moqBoxes ?? 1);

    const b2bPrice =
      wMeta.b2bPrice !== undefined
        ? wMeta.b2bPrice
        : econ.wholesalePrice != null
          ? econ.wholesalePrice
          : product.price;

    const barcode =
      cleanStoredBarcode(activeBatches[0]?.barcode || linkedBatches[0]?.barcode || cMeta.barcode || "") ||
      `GLV-${product.id}`;

    const mode: WholesaleAvailabilityMode =
      wMeta.availabilityMode && ["auto", "available", "limited", "on_request"].includes(wMeta.availabilityMode)
        ? wMeta.availabilityMode
        : "auto";

    result[product.id] = {
      productId: product.id,
      barcode,
      image: resolvedImage,
      locked: Boolean(cMeta.locked),
      warehouseLinked,
      activeWarehouseUnits,
      unitsPerBox,
      moqBoxes,
      costPrice: syncedCost,
      b2bPrice,
      expiry: warehouseExpiry || wMeta.expiryOverride || "",
      availabilityMode: mode,
      limitedQty: wMeta.limitedQty ?? null,
    };
  }

  return result;
}

export type SyncedWholesaleCatalogItem = {
  id: number;
  name: string;
  brand: string;
  size: string;
  image: string;
  price: number;
  stock: number | null;
  costPrice: number | null;
  wholesalePrice: number | null;
  wholesaleMoq: number | null;
  locked: boolean;
  barcode: string;
};

export async function syncWholesaleFromWarehouse(): Promise<{
  state: Record<number, WholesaleSyncedItemState>;
  items: SyncedWholesaleCatalogItem[];
  addedCount: number;
  syncedCount: number;
}> {
  // Guest preview: nothing is created, linked or written - the rate card simply stays as rendered.
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as never;
  const actor = await guard(["super", "b2b", "warehouse"]);
  const [rawBatches, initialProducts, economics, catalogMeta, wholesaleMeta] = await Promise.all([
    getWarehouseBatches() as Promise<StoredWarehouseBatch[]>,
    getAllProducts(),
    getProductEconomics(),
    getProductCatalogMeta(),
    getWholesaleRateMetaMap(),
  ]);

  const productIds = new Set(initialProducts.map((p) => p.id));

  // 1. Pull in any newly added active (!hidden) warehouse batches not yet listed in Catalog Products
  const unlinkedActive = rawBatches.filter((batch) => {
    if (isStoredBatchHidden(batch)) return false;
    if (batch.productId > 0 && productIds.has(batch.productId)) return false;
    const matchedExisting = initialProducts.some(
      (product) =>
        isBatchLinkedToProduct(batch, product, catalogMeta[product.id]?.barcode) ||
        compactTitleKey(batch.title || "") === compactTitleKey(product.name) ||
        (Boolean(product.brand.trim()) &&
          compactTitleKey(batch.title || "") === compactTitleKey(`${product.brand} ${product.name}`)),
    );
    return !matchedExisting;
  });

  const unlinkedGroups = new Map<string, StoredWarehouseBatch[]>();
  for (const batch of unlinkedActive) {
    const norm = normalizeBarcode(batch.barcode);
    const groupKey = norm ? `code:${norm}` : `id:${batch.id}`;
    if (!unlinkedGroups.has(groupKey)) {
      const peers = norm
        ? unlinkedActive.filter((candidate) => barcodesMatch(candidate.barcode, batch.barcode))
        : [batch];
      unlinkedGroups.set(groupKey, peers);
    }
  }

  let addedCount = 0;
  let batchesMutated = false;
  let econMutated = false;
  let catalogMetaMutated = false;
  let wholesaleMetaMutated = false;

  for (const [, batchGroup] of unlinkedGroups) {
    const primary = batchGroup[0];
    if (!primary) continue;
    const cleanCode = cleanStoredBarcode(primary.barcode);
    const { brand, title } = splitBrandAndTitle(primary.title);
    const cleanImg = extractBatchImage(primary);
    const totalActiveUnits = batchGroup
      .filter((b) => !isStoredBatchHidden(b))
      .reduce((sum, b) => sum + warehouseUnits(b), 0);
    const costFils = primary.costPrice ?? null;
    const ubox = Math.max(1, primary.unitsPerBox || 1);

    const [inserted] = await db
      .insert(products)
      .values({
        brand,
        name: title.slice(0, 240),
        size: "",
        category: "General",
        description: title,
        price: costFils ?? 0,
        image: cleanImg,
        lifestyleImage: "",
        rating: 4.8,
        visible: true,
        featured: false,
        stock: totalActiveUnits,
        badge: "",
        sortOrder: 0,
      })
      .returning({ id: products.id });

    if (inserted?.id) {
      addedCount += 1;
      productIds.add(inserted.id);
      for (const b of rawBatches) {
        if (batchGroup.some((member) => member.id === b.id) || (cleanCode && barcodesMatch(b.barcode, cleanCode))) {
          b.productId = inserted.id;
          batchesMutated = true;
        }
      }
      economics[inserted.id] = {
        ...economics[inserted.id],
        costPrice: costFils,
        wholesaleMoq: ubox,
      };
      econMutated = true;
      catalogMeta[inserted.id] = {
        ...catalogMeta[inserted.id],
        locked: false,
        barcode: cleanCode || String(inserted.id),
      };
      catalogMetaMutated = true;
      wholesaleMeta[inserted.id] = {
        ...wholesaleMeta[inserted.id],
        unitsPerBox: ubox,
        availabilityMode: "auto",
        limitedQty: null,
      };
      wholesaleMetaMutated = true;
    }
  }

  if (batchesMutated) await saveWarehouseBatches(rawBatches);
  if (catalogMetaMutated) await saveProductCatalogMeta(catalogMeta);

  // 2. Reconcile product stock & refresh Cost, Units/Box, Expiry Date, and Auto-Availability across all matching products
  const { storeProducts } = await syncLinkedProductsStockFromWarehouse(rawBatches);
  let syncedCount = 0;

  for (const product of storeProducts) {
    const cMeta = catalogMeta[product.id] || {};
    const linkedBatches = findBatchesForWholesaleProduct(rawBatches, product, cMeta.barcode);
    if (linkedBatches.length === 0) continue;
    syncedCount += 1;

    const activeBatches = linkedBatches.filter((b) => !isStoredBatchHidden(b));
    const batchWithCost =
      activeBatches.find((b) => b.costPrice != null) ??
      linkedBatches.find((b) => b.costPrice != null);
    if (batchWithCost?.costPrice != null && economics[product.id]?.costPrice !== batchWithCost.costPrice) {
      economics[product.id] = { ...economics[product.id], costPrice: batchWithCost.costPrice };
      econMutated = true;
    }

    const batchUbox =
      activeBatches.find((b) => b.unitsPerBox > 1)?.unitsPerBox ??
      activeBatches[0]?.unitsPerBox ??
      linkedBatches[0]?.unitsPerBox;
    const sortedExpiries = activeBatches
      .map((b) => (b.expiry || "").trim())
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
    const warehouseExpiry =
      sortedExpiries[0] ||
      linkedBatches.map((b) => (b.expiry || "").trim()).find(Boolean) ||
      "";

    const currentWMeta = wholesaleMeta[product.id] || {};
    wholesaleMeta[product.id] = {
      ...currentWMeta,
      ...(batchUbox ? { unitsPerBox: Math.max(1, batchUbox) } : {}),
      expiryOverride: warehouseExpiry,
      availabilityMode: "auto",
      limitedQty: null,
    };
    wholesaleMetaMutated = true;

    const cleanImg = extractBatchImage(activeBatches[0] ?? linkedBatches[0]);
    if (!cleanStoredImageUrl(product.image || "") && cleanImg) {
      product.image = cleanImg;
      await db.update(products).set({ image: cleanImg }).where(eq(products.id, product.id));
    }
  }

  if (econMutated) await saveProductEconomics(economics);
  if (wholesaleMetaMutated) await saveWholesaleRateMetaMap(wholesaleMeta);

  await recordAudit(actor.name, "B2B Sync Warehouse", `${syncedCount} synced · ${addedCount} added from Warehouse`);
  revalidatePath("/", "layout");
  revalidatePath("/admin", "page");

  const [freshState, freshProducts] = await Promise.all([getWholesaleRateCardState(), getAllProducts()]);
  const freshItems: SyncedWholesaleCatalogItem[] = freshProducts.map((product) => ({
    id: product.id,
    name: product.name,
    brand: product.brand,
    size: product.size,
    image: freshState[product.id]?.image || product.image,
    price: product.price,
    stock: freshState[product.id]?.activeWarehouseUnits ?? product.stock,
    costPrice: freshState[product.id]?.costPrice ?? economics[product.id]?.costPrice ?? null,
    wholesalePrice: freshState[product.id]?.b2bPrice ?? economics[product.id]?.wholesalePrice ?? null,
    wholesaleMoq: economics[product.id]?.wholesaleMoq ?? null,
    locked: Boolean(catalogMeta[product.id]?.locked),
    barcode: freshState[product.id]?.barcode || catalogMeta[product.id]?.barcode || `GLV-${product.id}`,
  }));

  return {
    state: freshState,
    items: freshItems,
    addedCount,
    syncedCount,
  };
}

export async function fetchImageAsDataUrl(url: string): Promise<string | null> {
  await guard(["super", "b2b", "warehouse"]);
  const trimmed = cleanStoredImageUrl(url || "");
  if (!/^https?:\/\//i.test(trimmed)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch(trimmed, {
      headers: {
        Accept: "image/avif,image/webp,image/apng,image/png,image/jpeg,image/*;q=0.8",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) return null;
    const contentType = (response.headers.get("content-type") || "image/jpeg").split(";")[0].trim();
    if (!contentType.startsWith("image/")) return null;
    const buf = await response.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > 5 * 1024 * 1024) return null;
    return `data:${contentType};base64,${Buffer.from(buf).toString("base64")}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function saveWholesaleRateCardPatch(input: {
  productId: number;
  costPrice?: number | null;
  b2bPrice?: number | null;
  unitsPerBox?: number;
  moqBoxes?: number;
  expiry?: string;
  availabilityMode?: WholesaleAvailabilityMode;
  limitedQty?: number | null;
}): Promise<{ ok: boolean }> {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<{ ok: boolean }>;
  const actor = await guard(["super", "b2b"]);
  const productId = Math.max(0, Math.round(Number(input.productId) || 0));
  if (!productId) return { ok: false };

  const [storeProducts, rawBatches, economics, catalogMeta, wholesaleMeta] = await Promise.all([
    getAllProducts(),
    getWarehouseBatches() as Promise<StoredWarehouseBatch[]>,
    getProductEconomics(),
    getProductCatalogMeta(),
    getWholesaleRateMetaMap(),
  ]);

  const product = storeProducts.find((item) => item.id === productId);
  if (!product) return { ok: false };

  const currentMeta: WholesaleRateMeta = { ...wholesaleMeta[productId] };
  const currentEcon = { ...economics[productId] };
  const linkedBatches = findBatchesForWholesaleProduct(rawBatches, product, catalogMeta[productId]?.barcode);
  let batchesChanged = false;
  let econChanged = false;

  if ("costPrice" in input) {
    const nextCost =
      input.costPrice === null || input.costPrice === undefined || !Number.isFinite(input.costPrice)
        ? null
        : Math.max(0, Math.round(input.costPrice));
    currentEcon.costPrice = nextCost;
    econChanged = true;
    for (const batch of linkedBatches) {
      if (!isStoredBatchHidden(batch)) {
        batch.costPrice = nextCost;
        batchesChanged = true;
      }
    }
  }

  if ("b2bPrice" in input) {
    const nextB2b =
      input.b2bPrice === null || input.b2bPrice === undefined || !Number.isFinite(input.b2bPrice)
        ? null
        : Math.max(0, Math.round(input.b2bPrice));
    currentMeta.b2bPrice = nextB2b;
    currentEcon.wholesalePrice = nextB2b;
    econChanged = true;
  }

  if ("unitsPerBox" in input && typeof input.unitsPerBox === "number" && Number.isFinite(input.unitsPerBox)) {
    const nextUbox = Math.max(1, Math.round(input.unitsPerBox));
    currentMeta.unitsPerBox = nextUbox;
    const boxes = Math.max(1, currentMeta.moqBoxes ?? 1);
    currentEcon.wholesaleMoq = boxes * nextUbox;
    econChanged = true;
    for (const batch of linkedBatches) {
      if (!isStoredBatchHidden(batch)) {
        batch.unitsPerBox = nextUbox;
        batchesChanged = true;
      }
    }
  }

  if ("moqBoxes" in input && typeof input.moqBoxes === "number" && Number.isFinite(input.moqBoxes)) {
    const nextBoxes = Math.max(1, Math.round(input.moqBoxes));
    currentMeta.moqBoxes = nextBoxes;
    const ubox = Math.max(1, currentMeta.unitsPerBox ?? currentEcon.wholesaleMoq ?? 1);
    currentEcon.wholesaleMoq = nextBoxes * ubox;
    econChanged = true;
  }

  if ("expiry" in input && typeof input.expiry === "string") {
    const trimmedExp = input.expiry.trim().slice(0, 10);
    currentMeta.expiryOverride = trimmedExp;
    const targetBatch = linkedBatches.find((b) => !isStoredBatchHidden(b)) ?? linkedBatches[0];
    if (targetBatch) {
      targetBatch.expiry = trimmedExp;
      batchesChanged = true;
    }
  }

  if ("availabilityMode" in input && input.availabilityMode) {
    currentMeta.availabilityMode = input.availabilityMode;
  }

  if ("limitedQty" in input) {
    currentMeta.limitedQty =
      input.limitedQty === null || input.limitedQty === undefined || !Number.isFinite(input.limitedQty)
        ? null
        : Math.max(0, Math.round(input.limitedQty));
  }

  wholesaleMeta[productId] = currentMeta;
  economics[productId] = currentEcon;

  const writes: Promise<unknown>[] = [saveWholesaleRateMetaMap(wholesaleMeta)];
  if (econChanged) writes.push(saveProductEconomics(economics));
  if (batchesChanged) {
    writes.push(saveWarehouseBatches(rawBatches));
  }
  await Promise.all(writes);

  if (batchesChanged) {
    await syncLinkedProductsStockFromWarehouse(rawBatches);
  }

  await recordAudit(actor.name, "B2B Rate Card edit", `Product #${productId} (${product.name})`);
  revalidatePath("/admin", "page");
  return { ok: true };
}

/* ------------------------------------------------------ Glova Waybill, COD Settlement Ledger & Isolated Courier Portal (/deliver) */

export type AdminOrderDeliveryEntry = {
  waybill: string;
  awb: string;
  courier: string;
  status: OrderStatus;
  payment: "card" | "cod";
  deliveryOtp: string;
  codSettled: boolean;
  codSettledAt: string;
  codSettledBy: string;
  deliveredAt: string;
  deliveredByDriverId: string;
  deliveredByDriverName: string;
  /** Warehouse → driver parcel pickup scan reconciliation. */
  driverPickedUpAt: string;
  driverPickedUpBy: string;
  deliveryMethod: "otp" | "leave_at_door" | "";
  podPhoto: string;
  podGps: string;
  podTimestamp: string;
  deliveryAttempts: DeliveryAttempt[];
  customerNotifiedStatus: string;
  customerNotifiedAt: string;
  customerNotifyError: string;
};

/* ------------------------------------------------------ In-House Driver Roster Administration (no env vars needed) */

export type DriverInput = {
  id?: string;
  name: string;
  phone?: string;
  vehicle?: string;
  pin?: string;
  status?: DriverStatus;
};

export type DriverActionResult = {
  ok: boolean;
  error?: string;
  drivers: Driver[];
};

export async function getDriversRoster(): Promise<{ drivers: Driver[] }> {
  await guard(["super", "warehouse"]);
  return { drivers: await getDrivers() };
}

export async function saveDriverAction(input: DriverInput): Promise<DriverActionResult> {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<DriverActionResult>;
  const actor = await guard(["super", "warehouse"]);
  const name = (input.name || "").trim().slice(0, 80);
  if (!name) return { ok: false, error: "Driver full name is required.", drivers: await getDrivers() };

  const pin = normalizeDriverPin(input.pin || "");
  if (!isValidDriverPin(pin)) {
    return { ok: false, error: "Driver PIN must be exactly 4 digits.", drivers: await getDrivers() };
  }

  const roster = await getDrivers();
  const editingId = (input.id || "").trim();
  if (await isDriverPinTaken(pin, editingId)) {
    return { ok: false, error: "That 4-digit PIN is already used by another driver.", drivers: roster };
  }

  const nowIso = new Date().toISOString();
  const existing = findDriverInRoster(roster, editingId);
  const record: Driver = {
    id: existing?.id || `drv-${Date.now().toString(36)}-${Math.round(Math.random() * 1000).toString(36)}`,
    name,
    phone: (input.phone || "").trim().slice(0, 32),
    vehicle: (input.vehicle || "").trim().slice(0, 90),
    pin,
    status: input.status === "suspended" ? "suspended" : "active",
    createdAt: existing?.createdAt || nowIso,
  };

  const next = existing ? roster.map((driver) => (driver.id === record.id ? record : driver)) : [...roster, record];
  await saveDrivers(next);
  await recordAudit(actor.name, existing ? "Driver Updated" : "Driver Added", `${record.name} · PIN ${record.pin} · ${record.status}`);
  revalidatePath("/admin", "page");
  revalidatePath("/deliver", "page");
  return { ok: true, drivers: next };
}

export async function setDriverStatusAction(driverId: string, status: DriverStatus): Promise<DriverActionResult> {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<DriverActionResult>;
  const actor = await guard(["super", "warehouse"]);
  const roster = await getDrivers();
  const target = findDriverInRoster(roster, driverId);
  if (!target) return { ok: false, error: "Driver not found.", drivers: roster };
  const resolvedStatus: DriverStatus = status === "suspended" ? "suspended" : "active";
  const next: Driver[] = roster.map((driver) =>
    driver.id === target.id ? { ...driver, status: resolvedStatus } : driver,
  );
  await saveDrivers(next);
  await recordAudit(actor.name, status === "suspended" ? "Driver Suspended" : "Driver Activated", target.name);
  revalidatePath("/admin", "page");
  revalidatePath("/deliver", "page");
  return { ok: true, drivers: next };
}

export async function deleteDriverAction(driverId: string): Promise<DriverActionResult> {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<DriverActionResult>;
  const actor = await guard(["super", "warehouse"]);
  const roster = await getDrivers();
  const target = findDriverInRoster(roster, driverId);
  if (!target) return { ok: false, error: "Driver not found.", drivers: roster };
  const next = roster.filter((driver) => driver.id !== target.id);
  await saveDrivers(next);
  await recordAudit(actor.name, "Driver Deleted", `${target.name} · PIN ${target.pin} removed`);
  revalidatePath("/admin", "page");
  revalidatePath("/deliver", "page");
  return { ok: true, drivers: next };
}

export async function generateDriverPinAction(): Promise<{ pin: string }> {
  // Guest preview: never mint (or persist) a real courier PIN.
  if (await isGuestPreviewSession()) return { pin: "0000" };
  await guard(["super", "warehouse"]);
  return { pin: generateDriverPin() };
}

/**
 * Finance 1-click handover: settles every delivered COD order still holding cash for one driver
 * (or for legacy deliveries that were made before individual driver logins existed).
 */
export async function settleDriverCodCashAction(driverId: string): Promise<{
  ok: boolean;
  settledCount: number;
  settledTotalFils: number;
  driverName: string;
  error?: string;
}> {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as never;
  const actor = await guard(["super", "warehouse"]);
  const meta = await getOrderMeta();
  const orderRows = await db.select({ id: orders.id, total: orders.total }).from(orders);
  const roster = await getDrivers();
  const key = (driverId || "").trim();
  const isUnassigned = key === "unassigned";
  const driver = findDriverInRoster(roster, key);
  if (!isUnassigned && !driver) {
    return { ok: false, settledCount: 0, settledTotalFils: 0, driverName: "", error: "Driver not found." };
  }

  const nowIso = new Date().toISOString();
  const label = isUnassigned ? "Unassigned / Dispatch" : driver?.name || "";
  let settledCount = 0;
  let settledTotalFils = 0;

  for (const row of orderRows) {
    const current = meta[row.id];
    if (!current || current.status !== "delivered") continue;
    if (current.payment !== "cod" || current.codSettled) continue;
    const holder = (current.deliveredByDriverId || "").trim() || "unassigned";
    if (holder !== key) continue;

    meta[row.id] = {
      ...current,
      codSettled: true,
      codSettledAt: nowIso,
      codSettledBy: actor.name,
      notes: [
        ...(current.notes ?? []),
        { text: `[COD Cash Settled · ${label}] Cash handed over & verified by ${actor.name}`, at: nowIso },
      ],
    };
    settledCount += 1;
    settledTotalFils += row.total;
  }

  if (settledCount > 0) {
    await saveOrderMeta(meta);
    await recordAudit(actor.name, "Driver COD Cash Settled", `${label}: ${settledCount} order(s)`);
    revalidatePath("/admin", "page");
  }
  return { ok: true, settledCount, settledTotalFils, driverName: label };
}

export async function getAdminOrdersDeliveryLedger(): Promise<{
  entries: Record<number, AdminOrderDeliveryEntry>;
  courierPin: string;
  courierPinFromEnv: boolean;
  drivers: Driver[];
}> {
  await guard(["super", "warehouse"]);
  const [orderRows, pinInfo] = await Promise.all([
    db.select({ id: orders.id, createdAt: orders.createdAt, address: orders.address }).from(orders),
    getCourierPortalPinInfo(),
  ]);
  const meta = await ensureOrdersWaybillAndOtp(orderRows);
  const entries: Record<number, AdminOrderDeliveryEntry> = {};

  for (const row of orderRows) {
    const m = meta[row.id];
    const waybill = m?.waybill || formatGlovaWaybill(row.id, row.createdAt);
    const payment = m?.payment ?? (row.address.startsWith("[Card Payment - Pending]") ? "card" : "cod");
    const status = m?.status && STATUS_IDS.includes(m.status) ? m.status : "new";
    entries[row.id] = {
      waybill,
      awb: m?.awb || waybill,
      courier: m?.courier || "",
      status,
      payment,
      deliveryOtp: m?.deliveryOtp || "0000",
      codSettled: payment === "card" ? true : Boolean(m?.codSettled ?? false),
      codSettledAt: m?.codSettledAt || "",
      codSettledBy: m?.codSettledBy || "",
      deliveredAt: m?.deliveredAt || "",
      deliveredByDriverId: m?.deliveredByDriverId || "",
      deliveredByDriverName: m?.deliveredByDriverName || "",
      driverPickedUpAt: m?.driverPickedUpAt || "",
      driverPickedUpBy: m?.driverPickedUpBy || "",
      deliveryMethod: m?.deliveryMethod || "",
      podPhoto: m?.podPhoto || "",
      podGps: m?.podGps || "",
      podTimestamp: m?.podTimestamp || "",
      deliveryAttempts: Array.isArray(m?.deliveryAttempts) ? m.deliveryAttempts : [],
      customerNotifiedStatus: m?.customerNotifiedStatus || "",
      customerNotifiedAt: m?.customerNotifiedAt || "",
      customerNotifyError: m?.customerNotifyError || "",
    };
  }

  return {
    entries,
    courierPin: pinInfo.pin,
    courierPinFromEnv: pinInfo.fromEnv,
    drivers: await getDrivers(),
  };
}

export async function settleCodOrderCash(orderId: number): Promise<{
  ok: boolean;
  settledAt: string;
  settledBy: string;
}> {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as never;
  const actor = await guard(["super", "warehouse"]);
  const id = Math.max(0, Math.round(Number(orderId) || 0));
  if (!id) return { ok: false, settledAt: "", settledBy: "" };

  const meta = await getOrderMeta();
  const current = meta[id];
  if (!current) return { ok: false, settledAt: "", settledBy: "" };

  const nowIso = new Date().toISOString();
  const waybill = current.waybill || formatGlovaWaybill(id);
  meta[id] = {
    ...current,
    codSettled: true,
    codSettledAt: nowIso,
    codSettledBy: actor.name,
    notes: [
      ...(current.notes ?? []),
      { text: `[COD Cash Settled] Cash handed over & verified by ${actor.name}`, at: nowIso },
    ],
  };
  await saveOrderMeta(meta);
  await recordAudit(actor.name, "COD Cash Settled", `Order #${id} (${waybill})`);
  revalidatePath("/admin", "page");
  return { ok: true, settledAt: nowIso, settledBy: actor.name };
}

export async function dispatchOrderOutForDelivery(
  orderId: number,
  courierName = "In-House Dubai Driver",
): Promise<{ ok: boolean; waybill: string }> {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<{ ok: boolean; waybill: string }>;
  const actor = await guard(["super", "warehouse"]);
  const id = Math.max(0, Math.round(Number(orderId) || 0));
  if (!id) return { ok: false, waybill: "" };

  const [record] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!record) return { ok: false, waybill: "" };

  const meta = await ensureOrdersWaybillAndOtp([{ id: record.id, createdAt: record.createdAt, address: record.address }]);
  const current = meta[id];
  const waybill = current?.waybill || formatGlovaWaybill(id, record.createdAt);
  const courier = (courierName || current?.courier || "In-House Dubai Driver").trim().slice(0, 80);
  const awb = current?.awb?.trim() || waybill;

  meta[id] = {
    ...current,
    status: "out",
    payment: current?.payment ?? orderPayment(record, meta),
    promo: current?.promo ?? "",
    notes: current?.notes ?? [],
    courier,
    awb,
    waybill,
    deliveryOtp: current?.deliveryOtp || generateCustomerOtp(),
    codSettled: current?.codSettled ?? (orderPayment(record, meta) === "card"),
  };
  await saveOrderMeta(meta);
  await recordAudit(actor.name, "Out for Delivery", `Order #${id} (${waybill}) via ${courier}`);
  await deliverCustomerNotification(id, "out", courier, waybill, true);
  revalidatePath("/admin", "page");
  revalidatePath("/deliver", "page");
  return { ok: true, waybill };
}

export async function updateCourierPortalPinAction(newPin: string): Promise<{ ok: boolean; pin: string; error?: string }> {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<{ ok: boolean; pin: string; error?: string }>;
  const actor = await guard(["super", "warehouse"]);
  const info = await getCourierPortalPinInfo();
  if (info.fromEnv) {
    return { ok: false, pin: info.pin, error: "Courier PIN is managed via COURIER_PIN environment variable." };
  }
  const cleaned = (newPin || "").trim();
  if (cleaned.length < 4 || cleaned.length > 32) {
    return { ok: false, pin: info.pin, error: "Courier PIN must be at least 4 characters." };
  }
  await saveCourierPortalPin(cleaned);
  await recordAudit(actor.name, "Courier PIN updated", "Updated /deliver Courier Access PIN");
  revalidatePath("/admin", "page");
  return { ok: true, pin: cleaned };
}

/* ------------------------------------------------------ Isolated Courier Session (Zero /admin privileges) */
const COURIER_COOKIE_NAME = "glova_courier";
const COURIER_SESSION_TTL = 12 * 60 * 60;

function courierSigningSecret(): string {
  return (
    process.env.COURIER_PIN ||
    process.env.ADMIN_SESSION_SECRET ||
    process.env.ADMIN_PASSWORD ||
    process.env.DATABASE_URL ||
    "glova-courier-fallback-key"
  );
}

function signCourierToken(payload: string): string {
  return createHmac("sha256", courierSigningSecret())
    .update("glova-isolated-courier/v1:")
    .update(payload)
    .digest("base64url");
}

export type CourierSession = {
  authenticated: boolean;
  driverId: string;
  driverName: string;
  isMasterPin: boolean;
};

function encodeCourierPayload(exp: number, driverId: string, driverName: string, isMasterPin: boolean): string {
  const body = JSON.stringify({ e: exp, d: driverId, n: driverName, m: isMasterPin, r: randomBytes(8).toString("base64url") });
  return Buffer.from(body, "utf8").toString("base64url");
}

function decodeCourierPayload(payload: string): { exp: number; driverId: string; driverName: string; isMasterPin: boolean } | null {
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      e?: number; d?: string; n?: string; m?: boolean;
    };
    if (!parsed || typeof parsed.e !== "number") return null;
    return {
      exp: parsed.e,
      driverId: (parsed.d || "").slice(0, 64),
      driverName: (parsed.n || "").slice(0, 96),
      isMasterPin: Boolean(parsed.m),
    };
  } catch {
    return null;
  }
}

async function readCourierSession(): Promise<{ exp: number; driverId: string; driverName: string; isMasterPin: boolean } | null> {
  const jar = await cookies();
  const raw = jar.get(COURIER_COOKIE_NAME)?.value ?? "";
  const dotIdx = raw.lastIndexOf(".");
  if (dotIdx < 1) return null;
  const payload = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);
  const decoded = decodeCourierPayload(payload);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!decoded || !decoded.exp || decoded.exp <= nowSec || decoded.exp > nowSec + COURIER_SESSION_TTL + 60) return null;
  const expectedBuf = Buffer.from(signCourierToken(payload));
  const actualBuf = Buffer.from(sig);
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) return null;
  return decoded;
}

async function isCourierAuthenticated(): Promise<boolean> {
  return (await readCourierSession()) !== null;
}

/** Signed, isolated courier session identity (driver ID + name) — zero /admin privileges. */
async function openCourierSession(driverId: string, driverName: string, isMasterPin: boolean): Promise<void> {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = encodeCourierPayload(nowSec + COURIER_SESSION_TTL, driverId, driverName, isMasterPin);
  const token = `${payload}.${signCourierToken(payload)}`;
  (await cookies()).set(COURIER_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: COURIER_SESSION_TTL,
  });
}

/**
 * Individual driver login: a personal 4-digit PIN from the roster created in /admin unlocks /deliver
 * for that driver only. The shared master Courier PIN still works as the dispatch fallback.
 */
export async function courierPinLogin(pin: string): Promise<{ ok: boolean; driverId?: string; driverName?: string; error?: string }> {
  const supplied = (pin || "").trim();

  if (normalizeDriverPin(supplied).length === DRIVER_PIN_LENGTH) {
    const driver = await findDriverByPin(supplied);
    if (driver) {
      if (driver.status !== "active") {
        return { ok: false, error: `Driver account for ${driver.name} is suspended. Contact Glova Dispatch.` };
      }
      await openCourierSession(driver.id, driver.name, false);
      return { ok: true, driverId: driver.id, driverName: driver.name };
    }
  }

  const master = await verifyCourierAccessPin(supplied);
  if (!master) {
    return { ok: false, error: "Invalid Driver PIN. Please check with Glova Dispatch." };
  }

  const fallback = masterDriverIdentity();
  await openCourierSession(fallback.id, fallback.name, true);
  return { ok: true, driverId: fallback.id, driverName: fallback.name };
}

export async function courierLogout(): Promise<void> {
  (await cookies()).set(COURIER_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export type CourierOrderCard = {
  id: number;
  waybill: string;
  customerName: string;
  phone: string;
  address: string;
  payment: "card" | "cod";
  totalFils: number;
  piecesCount: number;
  courierPartner: string;
  attemptCount: number;
  lastAttemptNote: string;
  /** Set once this parcel was scanned by the driver at the warehouse door. */
  driverPickedUpAt: string;
  driverPickedUpBy: string;
};

function cleanDisplayAddress(rawAddress: string): string {
  return (rawAddress || "")
    .replace(/^\[Card Payment - Pending\]\s*/i, "")
    .replace(/\s*·?\s*Phone:\s*[^·\n]+/gi, "")
    .replace(/\s*·?\s*(?:Shipping|Discount):\s*AED\s*[\d.]+/gi, "")
    .trim();
}

export async function getCourierOutForDeliveryOrders(): Promise<{
  authorized: boolean;
  driverId: string;
  driverName: string;
  orders: CourierOrderCard[];
}> {
  const session = await readCourierSession();
  if (!session) {
    return { authorized: false, driverId: "", driverName: "", orders: [] };
  }
  const roster = await getDrivers();
  const saved = findDriverInRoster(roster, session.driverId);
  const driverId = saved?.id || session.driverId;
  const driverName = saved?.name || session.driverName || masterDriverIdentity().name;

  const orderRows = await db.select().from(orders).orderBy(desc(orders.createdAt));
  const meta = await ensureOrdersWaybillAndOtp(orderRows);

  const activeOutOrders: CourierOrderCard[] = [];
  for (const row of orderRows) {
    if (orderStatus(row, meta) !== "out") continue;
    const m = meta[row.id];
    const waybill = m?.waybill || formatGlovaWaybill(row.id, row.createdAt);
    const payment = orderPayment(row, meta);
    const lines = orderLines(row);
    const piecesCount = lines.reduce((sum, l) => sum + Math.max(0, l.qty), 0);
    const attempts = Array.isArray(m?.deliveryAttempts) ? m.deliveryAttempts : [];

    // STRICT SECURITY: Never include deliveryOtp, cost prices, margins, or admin notes!
    activeOutOrders.push({
      id: row.id,
      waybill,
      customerName: row.name,
      phone: phoneOf(row.address),
      address: cleanDisplayAddress(row.address),
      payment,
      totalFils: row.total,
      piecesCount,
      courierPartner: m?.courier || "Glova Express",
      attemptCount: attempts.length,
      lastAttemptNote: attempts[attempts.length - 1]?.note || "",
      driverPickedUpAt: m?.driverPickedUpAt || "",
      driverPickedUpBy: m?.driverPickedUpBy || "",
    });
  }

  return { authorized: true, driverId, driverName, orders: activeOutOrders };
}

/**
 * Mandatory warehouse → driver parcel pickup scan. The driver scans each `G-...` barcode at the
 * warehouse door; the parcel is then stamped with the driver and time so the admin manifest total and
 * the driver's scanned count reconcile. Idempotent, and never exposes OTP or cost data.
 */
export async function recordDriverPickupScan(input: { waybill: string }): Promise<{
  ok: boolean;
  error?: string;
  waybill?: string;
  at?: string;
  already?: boolean;
  manifestTotal: number;
  scannedCount: number;
  orders: CourierOrderCard[];
}> {
  // Guest preview: no pickup scan is recorded against live parcels.
  if (await isGuestPreviewSession()) return { ...SIMULATED_WRITE, manifestTotal: 0, scannedCount: 0, orders: [] as CourierOrderCard[] } as never;
  const empty = { manifestTotal: 0, scannedCount: 0, orders: [] as CourierOrderCard[] };
  const session = await readCourierSession();
  if (!session) return { ok: false, error: "Courier session expired. Please unlock with your Driver PIN.", ...empty };
  const scanned = normalizeWaybillCode(input?.waybill || "");
  if (!scanned) return { ok: false, error: "Scan or type the G-... parcel barcode first.", ...empty };

  const roster = await getDrivers();
  const driver = findDriverInRoster(roster, session.driverId);
  const driverName = driver?.name || session.driverName || masterDriverIdentity().name;
  const driverId = driver?.id || session.driverId || "";

  const orderRows = await db.select().from(orders).orderBy(desc(orders.createdAt));
  const meta = await ensureOrdersWaybillAndOtp(orderRows);

  let targetId = 0;
  for (const row of orderRows) {
    if (orderStatus(row, meta) !== "out") continue;
    const waybill = meta[row.id]?.waybill || formatGlovaWaybill(row.id, row.createdAt);
    if (normalizeWaybillCode(waybill) === scanned) {
      targetId = row.id;
      break;
    }
  }
  if (!targetId) return { ok: false, error: `Parcel ${scanned} is not on your Out for Delivery manifest. Check with Glova Dispatch.`, ...empty };

  const stamped = markDriverPickup(meta[targetId], driverName, driverId);
  if (stamped.changed) {
    meta[targetId] = stamped.entry;
    await saveOrderMeta(meta);
    await recordAudit(driverName, "Warehouse Pickup", `Parcel ${scanned} scanned & verified at pickup`);
    revalidatePath("/admin", "page");
    revalidatePath("/deliver", "page");
  }

  const fresh = await getCourierOutForDeliveryOrders();
  return {
    ok: true,
    waybill: scanned,
    at: stamped.entry.driverPickedUpAt || "",
    already: !stamped.changed,
    manifestTotal: fresh.orders.length,
    scannedCount: fresh.orders.filter((card) => isDriverPickupVerified(card)).length,
    orders: fresh.orders,
  };
}

async function sendCustomerDeliveredEmail(params: {
  orderId: number;
  customerName: string;
  customerEmail: string;
  waybill: string;
  totalFils: number;
  payment: "card" | "cod";
  deliveryMethod: "otp" | "leave_at_door";
}): Promise<{ sentAt?: string; error?: string }> {
  const s = await getSettings();
  if (s.adminCustomerEmails === "false") {
    return { error: "Customer status emails disabled in settings." };
  }
  const to = (params.customerEmail || "").trim();
  const apiKey = (process.env.RESEND_API_KEY || "").trim();
  if (!to || !apiKey) {
    return {};
  }
  const from = (process.env.RESEND_FROM_EMAIL || "Glova Cosmetics <orders@glova.ae>").trim();
  const amountAed = `AED ${(params.totalFils / 100).toFixed(2)}`;
  const methodLabel =
    params.deliveryMethod === "leave_at_door"
      ? "Left safely at door / security (with photo & GPS verification)"
      : "Handed over with Customer OTP verification";

  const subject = `Delivered: Your Glova Cosmetics Order #${params.orderId} (${params.waybill})`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#2e1520;line-height:1.6">
      <h2 style="color:#9a5d52;font-style:italic;margin-bottom:8px">Glova Cosmetics · Order Delivered ✓</h2>
      <p>Hello <b>${params.customerName}</b>,</p>
      <p>Your Glova Cosmetics order <b>#${params.orderId}</b> (Waybill: <b>${params.waybill}</b>) has been delivered.</p>
      <div style="background:#fdf0eb;border:1px solid #dfc1b5;border-radius:10px;padding:14px;margin:16px 0;font-size:13px">
        <div><b>Waybill:</b> ${params.waybill}</div>
        <div><b>Order Total:</b> ${amountAed} (${params.payment === "card" ? "Paid by Card" : "Cash on Delivery — Paid"})</div>
        <div><b>Verification:</b> ${methodLabel}</div>
      </div>
      <p style="font-size:13px;color:#6b5a56">شكراً لاختياركم Glova Cosmetics — تم تسليم طلبكم بنجاح.</p>
    </div>
  `;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, html }),
    });
    if (!res.ok) {
      return { error: `Email API HTTP ${res.status}` };
    }
    return { sentAt: new Date().toISOString() };
  } catch {
    return { error: "Could not reach email service." };
  }
}

export async function completeCourierDelivery(input: {
  orderId: number;
  scannedWaybill: string;
  mode: "otp" | "leave_at_door";
  otp?: string;
  cashCollectedConfirmed?: boolean;
  podPhoto?: string;
  podGps?: string;
  podTimestamp?: string;
}): Promise<{
  ok: boolean;
  error?: string;
  waybill?: string;
  whatsappUrl?: string;
}> {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<{ ok: boolean; error?: string; waybill?: string; whatsappUrl?: string }>;
  const courierSession = await readCourierSession();
  if (!courierSession) {
    return { ok: false, error: "Courier session expired. Please unlock with your Courier PIN." };
  }
  // Permanent per-driver accountability: every delivery is stamped with the driver who made it.
  const deliveryRoster = await getDrivers();
  const deliveryDriver = findDriverInRoster(deliveryRoster, courierSession.driverId);
  const courierDriverId = deliveryDriver?.id || courierSession.driverId;
  const courierDriverName = deliveryDriver?.name || courierSession.driverName || masterDriverIdentity().name;

  const orderId = Math.max(0, Math.round(Number(input.orderId) || 0));
  if (!orderId) return { ok: false, error: "Invalid order ID." };

  const [record] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!record) return { ok: false, error: "Order not found." };

  const meta = await ensureOrdersWaybillAndOtp([{ id: record.id, createdAt: record.createdAt, address: record.address }]);
  const current = meta[orderId];
  if (!current || orderStatus(record, meta) !== "out") {
    return { ok: false, error: "This order is no longer Out for Delivery." };
  }

  const expectedWaybill = current.waybill || formatGlovaWaybill(record.id, record.createdAt);
  if (normalizeWaybillCode(input.scannedWaybill) !== normalizeWaybillCode(expectedWaybill)) {
    return {
      ok: false,
      error: `Scanned barcode does not match package Waybill (${expectedWaybill}). Please scan the correct G-... label.`,
    };
  }

  // WAREHOUSE → DRIVER RECONCILIATION: a parcel can only be delivered after it was physically
  // scanned for pickup at the warehouse door, so manifest totals and driver counts always match.
  if (!isDriverPickupVerified(current)) {
    return {
      ok: false,
      error: `Parcel ${expectedWaybill} has not been scanned for pickup at the warehouse yet. Use "Scan Parcel for Pickup" at the warehouse door before confirming the delivery.`,
    };
  }

  const payment = orderPayment(record, meta);
  const nowIso = new Date().toISOString();
  const expectedOtp = (current.deliveryOtp || "").trim();

  if (payment === "cod") {
    // STRICT COD FRAUD-PROOF RULE: Cash-First + Mandatory 4-Digit OTP (NEVER Leave-at-Door)
    if (input.mode !== "otp") {
      return {
        ok: false,
        error: "COD orders cannot be left at the door. Cash collection and Customer 4-Digit OTP are mandatory.",
      };
    }
    if (!input.cashCollectedConfirmed) {
      return {
        ok: false,
        error: "You must confirm Cash Collected in Hand before entering the Customer OTP.",
      };
    }
    const suppliedOtp = (input.otp || "").trim();
    if (!/^\d{4}$/.test(suppliedOtp) || suppliedOtp !== expectedOtp) {
      return {
        ok: false,
        error: "Incorrect 4-digit Customer OTP. Ask the customer for their secret Glova delivery code.",
      };
    }

    meta[orderId] = {
      ...current,
      status: "delivered",
      deliveredAt: nowIso,
      deliveryMethod: "otp",
      cashCollectedAt: nowIso,
      codSettled: false,
      codSettledAt: "",
      codSettledBy: "",
      deliveredByDriverId: courierDriverId,
      deliveredByDriverName: courierDriverName,
      notes: [
        ...(current.notes ?? []),
        {
          text: `[Delivered · COD] Cash AED ${(record.total / 100).toFixed(2)} collected by ${courierDriverName} & Customer OTP verified (Unsettled courier cash)`,
          at: nowIso,
        },
      ],
    };
  } else {
    // CARD-PAID ORDER: Either Customer 4-Digit OTP OR Leave at Door (Photo + GPS + Timestamp)
    if (input.mode === "otp") {
      const suppliedOtp = (input.otp || "").trim();
      if (!/^\d{4}$/.test(suppliedOtp) || suppliedOtp !== expectedOtp) {
        return {
          ok: false,
          error: "Incorrect 4-digit Customer OTP. Verify the code with the customer or use Leave at Door with photo & GPS.",
        };
      }
      meta[orderId] = {
        ...current,
        status: "delivered",
        deliveredAt: nowIso,
        deliveryMethod: "otp",
        codSettled: true,
        deliveredByDriverId: courierDriverId,
        deliveredByDriverName: courierDriverName,
        notes: [
          ...(current.notes ?? []),
          { text: `[Delivered · Card] Handed over by ${courierDriverName} with Customer 4-Digit OTP verification`, at: nowIso },
        ],
      };
    } else {
      const photo = (input.podPhoto || "").trim();
      const gps = (input.podGps || "").trim().slice(0, 120);
      const podTs = (input.podTimestamp || nowIso).trim().slice(0, 60);
      if (!photo.startsWith("data:image/")) {
        return { ok: false, error: "Live camera photo of the package at the door/security is mandatory." };
      }
      if (photo.length > 1_800_000) {
        return { ok: false, error: "Photo is too large. Retake photo using the portal camera button." };
      }
      if (!gps) {
        return { ok: false, error: "GPS coordinates are mandatory for Leave-at-Door delivery." };
      }

      meta[orderId] = {
        ...current,
        status: "delivered",
        deliveredAt: nowIso,
        deliveryMethod: "leave_at_door",
        podPhoto: photo,
        podGps: gps,
        podTimestamp: podTs,
        codSettled: true,
        deliveredByDriverId: courierDriverId,
        deliveredByDriverName: courierDriverName,
        notes: [
          ...(current.notes ?? []),
          { text: `[Delivered · Leave at Door by ${courierDriverName}] Photo + GPS (${gps}) captured at ${podTs}`, at: nowIso },
        ],
      };
    }
  }

  const emailRes = await sendCustomerDeliveredEmail({
    orderId: record.id,
    customerName: record.name,
    customerEmail: record.email,
    waybill: expectedWaybill,
    totalFils: record.total,
    payment,
    deliveryMethod: input.mode,
  });

  if (emailRes.sentAt) {
    meta[orderId].customerNotifiedStatus = "delivered";
    meta[orderId].customerNotifiedAt = emailRes.sentAt;
    meta[orderId].customerNotifyError = "";
  } else if (emailRes.error) {
    meta[orderId].customerNotifyError = emailRes.error;
  }

  await saveOrderMeta(meta);
  await recordAudit(
    "Courier Portal",
    "Order Delivered",
    `Order #${orderId} (${expectedWaybill}) · ${payment.toUpperCase()} · ${input.mode === "otp" ? "OTP Verified" : `Leave at Door (${input.podGps})`}`,
  );

  const phoneDigits = whatsappNumber(phoneOf(record.address) || record.address);
  const aedFormatted = `AED ${(record.total / 100).toFixed(2)}`;
  const waMessage =
    input.mode === "leave_at_door"
      ? `Hello ${record.name}, your Glova Cosmetics order #${record.id} (Waybill ${expectedWaybill}) has been safely delivered at your door/security. Thank you!\nمرحباً ${record.name}، تم تسليم طلبكم من Glova Cosmetics رقم #${record.id} (${expectedWaybill}) عند الباب/الأمن بنجاح. شكراً لكم!`
      : `Hello ${record.name}, your Glova Cosmetics order #${record.id} (Waybill ${expectedWaybill} · ${aedFormatted}) has been delivered. Thank you!\nمرحباً ${record.name}، تم تسليم طلبكم من Glova Cosmetics رقم #${record.id} (${expectedWaybill}) بنجاح. شكراً لكم!`;

  const whatsappUrl = phoneDigits
    ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(waMessage)}`
    : "";

  revalidatePath("/deliver", "page");
  revalidatePath("/admin", "page");

  return {
    ok: true,
    waybill: expectedWaybill,
    whatsappUrl,
  };
}

export async function reportCourierDeliveryAttempt(input: {
  orderId: number;
  scannedWaybill?: string;
  reason: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<{ ok: boolean; error?: string }>;
  if (!(await isCourierAuthenticated())) {
    return { ok: false, error: "Courier session expired. Please unlock with your Courier PIN." };
  }

  const orderId = Math.max(0, Math.round(Number(input.orderId) || 0));
  const reason = (input.reason || "").trim().slice(0, 300);
  if (!orderId) return { ok: false, error: "Invalid order ID." };
  if (!reason) return { ok: false, error: "Please select or enter a reason for the failed delivery attempt." };

  const [record] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!record) return { ok: false, error: "Order not found." };

  const meta = await ensureOrdersWaybillAndOtp([{ id: record.id, createdAt: record.createdAt, address: record.address }]);
  const current = meta[orderId];
  if (!current || orderStatus(record, meta) !== "out") {
    return { ok: false, error: "This order is no longer active on the delivery route." };
  }

  const expectedWaybill = current.waybill || formatGlovaWaybill(record.id, record.createdAt);
  const nowIso = new Date().toISOString();

  // Log failed attempt and return package to warehouse ("packing") without closing as Delivered
  meta[orderId] = {
    ...current,
    status: "packing",
    deliveryAttempts: [...(current.deliveryAttempts ?? []), { at: nowIso, note: reason }],
    notes: [
      ...(current.notes ?? []),
      { text: `[Delivery Attempt Failed / Reschedule] ${reason} — Returning package ${expectedWaybill} to warehouse`, at: nowIso },
    ],
  };

  await saveOrderMeta(meta);
  await recordAudit("Courier Portal", "Delivery Reschedule", `Order #${orderId} (${expectedWaybill}): ${reason}`);
  revalidatePath("/deliver", "page");
  revalidatePath("/admin", "page");

  return { ok: true };
}

/**
 * Review moderation: removes one published review (spam / abuse).
 *
 * The Guest preview role is blocked BEFORE any read or write, exactly like every other mutating
 * action in this file, so a guest can never delete (or even re-save) real review data.
 */
export async function deleteReview(id: string): Promise<{ ok: boolean }> {
  if (await isGuestPreviewSession()) return SIMULATED_WRITE as unknown as Promise<{ ok: boolean }>;
  const actor = await guard(["super"]);
  if (!actor || typeof id !== "string" || !id || id.length > 64) return { ok: false };
  const reviews = await getReviews();
  const target = reviews.find((review) => review.id === id);
  if (!target) return { ok: false };
  await saveReviews(reviews.filter((review) => review.id !== id));
  await recordAudit(actor.name, "Review deleted", `Product #${target.productId} · order #${target.orderId} · ${target.rating}★ · ${target.name}`);
  revalidatePath("/", "layout");
  return { ok: true };
}