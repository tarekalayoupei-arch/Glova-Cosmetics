"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { enquiries, orders, products, subscribers } from "@/db/schema";
import { closeAdminSession, getAdminActor, openAdminSession, openStaffSession } from "@/lib/admin-auth";
import type { AdminRole } from "@/lib/team";
import { removeStaffAccount, saveStaffAccount, setStaffActive } from "@/lib/team";
import { DEFAULT_MAINTENANCE_MESSAGE, defaultSettings, getSettings, saveSettings, type SiteSettings, type TextSettingKey } from "@/lib/settings";
import { sendTestAlert, notifyCustomerOrderStatus } from "@/lib/notify";
import type { CustomerNotifyResult, CustomerOrderStatus } from "@/lib/notify";
import { arabicFieldsFromForm, getAllProducts, productColumns } from "@/lib/products";
import { STATUS_IDS, STAGE_IDS, getGalleries, getLeadMeta, getOrderMeta, getPromos, getSubscriberMeta, saveGalleries, saveLeadMeta, saveOrderMeta, savePromos, saveSubscriberMeta, type LeadStage, type OrderStatus, type Promo, getProductEconomics, saveProductEconomics, recordAudit, orderLines, phoneOf, getWarehouseBatches, saveWarehouseBatches, syncWarehouseStock, warehouseUnits } from "@/lib/operations";
import type { WarehouseBatch } from "@/lib/operations";

async function guard(roles: AdminRole[] = ["super", "warehouse", "b2b"]) {
  const actor = await getAdminActor();
  if (!actor || !roles.includes(actor.role)) redirect(actor ? "/admin" : "/admin?login=invalid");
  return actor;
}

async function deliverCustomerNotification(id: number, status: CustomerOrderStatus, courier: string, awb: string, force = false): Promise<CustomerNotifyResult> {
  const meta = await getOrderMeta();
  const current = meta[id];
  if (!force && current?.customerNotifiedStatus === status && current.customerNotifiedAt && !current.customerNotifyError) {
    return { ok: true, sentAt: current.customerNotifiedAt, status };
  }
  if ((await getSettings()).adminCustomerEmails === "false") return { ok: false, error: "Automatic customer status emails are disabled in Master Control Panel.", status };
  const [record] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!record) return { ok: false, error: "Order not found.", status };
  const order = {
    ...record,
    createdAt: record.createdAt.toISOString(),
    phone: phoneOf(record.address),
    payment: current?.payment ?? "cod",
    promo: current?.promo ?? "",
    items: orderLines(record),
  };
  const result = await notifyCustomerOrderStatus(order, status, courier, awb);
  meta[id] = {
    ...current,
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
const SWITCH_KEYS = ["enableOrdering", "enableCardPayment", "emailAlertsEnabled", "alertOnNewOrder", "alertOnWholesale", "alertOnBrandSupply", "alertOnContact", "featureCheckout", "featureStripe", "featureCod", "featurePromoCodes", "featureLowStockCounter", "featureBrands", "featurePartnerPage", "featureNewsletter", "featureWhatsApp", "featureRatings", "featureArabic", "adminStrictPrintLock", "adminCustomerEmails", "adminFefoAlerts", "adminLowStockBanner", "adminProfitDisplay", "adminBarcodeScan"] as const;

/** The eight footer policy fields, editable in the dedicated Policies tab. */
const POLICY_KEYS = [
  "shippingPolicy", "shippingPolicyAr", "returnPolicy", "returnPolicyAr", "privacyPolicy", "privacyPolicyAr", "termsPolicy", "termsPolicyAr",
] as const satisfies readonly (keyof SiteSettings)[];

export async function updateSettings(fd: FormData) {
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
  await guard(["super"]);
  const id = Number(fd.get("id"));
  const data = productFromForm(fd);
  // The Arabic fields are saved once their columns exist; until then the product is still saved.
  const arabic = await arabicFieldsFromForm(fd);
  if (id) await db.update(products).set({ ...data, ...arabic }).where(eq(products.id, id));
  else await db.insert(products).values({ ...data, ...arabic });
  revalidatePath("/", "layout");
  redirect("/admin?tab=products&saved=1");
}
export async function duplicateProduct(fd: FormData) {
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

export async function quickEditProduct(fd: FormData) {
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
  await guard(["super"]);
  const ids = listIds(fd);
  const action = String(fd.get("action") ?? "");
  if (ids.length) {
    if (action === "badge") await db.update(products).set({ badge: String(fd.get("badge") ?? "").trim().slice(0, 40) }).where(inArray(products.id, ids));
    else await db.update(products).set({ visible: action === "show" }).where(inArray(products.id, ids));
    revalidatePath("/", "layout");
  }
  revalidatePath("/admin", "page");
}

/** Sets the status of one order ("id") or of many ("ids", comma separated) in one go. */
export async function setOrderStatus(fd: FormData) {
  const actor = await guard(["super", "warehouse"]);
  const status = String(fd.get("status") ?? "");
  const targets = listIds(fd);
  if (!targets.length && Number(fd.get("id"))) targets.push(Number(fd.get("id")));
  if (STATUS_IDS.includes(status)) {
    const meta = await getOrderMeta();
    const transitions: { id: number; previous?: OrderStatus; courier: string; awb: string }[] = [];
    for (const id of targets) {
      transitions.push({ id, previous: meta[id]?.status, courier: meta[id]?.courier || "", awb: meta[id]?.awb || "" });
      meta[id] = { ...meta[id], status: status as OrderStatus, payment: meta[id]?.payment ?? "cod", promo: meta[id]?.promo ?? "", notes: meta[id]?.notes ?? [] };
    }
    await saveOrderMeta(meta);
    await recordAudit(actor.name, "Order status", `${targets.map((id) => `#${id}`).join(", ")} → ${status}`);
    if (status === "packing" || status === "out") {
      for (const transition of transitions) {
        const readyToShip = status === "packing" || (!!transition.courier && !!transition.awb);
        if (readyToShip && transition.previous !== status) await deliverCustomerNotification(transition.id, status, transition.courier, transition.awb);
      }
    }
  }
  revalidatePath("/admin", "page");
}

export async function advanceOrderAndNotify(id: number, status: "packing" | "out") {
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
  await guard(["super", "b2b"]);
  const id = Number(fd.get("id"));
  const status = String(fd.get("status") ?? "");
  if (["new", "contacted", "closed"].includes(status)) await db.update(enquiries).set({ status }).where(eq(enquiries.id, id));
  revalidatePath("/admin", "page");
}
export async function deleteEnquiry(fd: FormData) {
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
  await guard(["super"]);
  const code = String(fd.get("code") ?? "");
  await savePromos((await getPromos()).filter((item) => item.code !== code));
  revalidatePath("/", "layout");
  redirect("/admin?tab=promotions");
}

/** Status, tags and note of a newsletter subscriber. */
export async function setSubscriberMeta(fd: FormData) {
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
  await guard(["super"]);
  return sendTestAlert();
}


export async function staffLogin(fd: FormData) {
  if (!(await openStaffSession(fd.get("username"), fd.get("password")))) redirect("/admin/login?error=1");
  redirect("/admin");
}

export async function setShipment(fd: FormData) {
  const actor = await guard(["super", "warehouse"]);
  const id = Number(fd.get("id"));
  if (!id) return;
  const courier = String(fd.get("courier") || "").slice(0, 80);
  const awb = String(fd.get("awb") || "").trim().slice(0, 100);
  const meta = await getOrderMeta();
  const previous = meta[id];
  const complete = !!courier && !!awb && previous?.status !== "cancelled";
  meta[id] = { ...meta[id], status: complete ? "out" : meta[id]?.status ?? "new", payment: meta[id]?.payment ?? "cod", promo: meta[id]?.promo ?? "", notes: meta[id]?.notes ?? [], courier, awb };
  await saveOrderMeta(meta);
  await recordAudit(actor.name, "Shipment", `Order #${id}: ${courier} ${awb}`);
  if (complete && (previous?.status !== "out" || previous?.courier !== courier || previous?.awb !== awb || !previous?.customerNotifiedAt || previous?.customerNotifyError)) {
    await deliverCustomerNotification(id, "out", courier, awb, previous?.courier !== courier || previous?.awb !== awb);
  }
  revalidatePath("/admin", "page");
}

export async function createStaff(fd: FormData) {
  const actor = await guard(["super"]);
  const role = String(fd.get("role")) as AdminRole;
  if (!["super", "warehouse", "b2b"].includes(role)) return;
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
  const actor = await guard(["super"]);
  const id = String(fd.get("id") || "");
  await setStaffActive(id, fd.get("active") === "true");
  await recordAudit(actor.name, "Team toggle", id);
  revalidatePath("/admin", "page");
}
export async function deleteStaff(fd: FormData) {
  const actor = await guard(["super"]);
  const id = String(fd.get("id") || "");
  await removeStaffAccount(id);
  await recordAudit(actor.name, "Team remove", id);
  revalidatePath("/admin", "page");
}


/* ------------------------------------------------------ full WMS inventory actions */
const nonNegative = (value: FormDataEntryValue | null, fallback = 0) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.round(number)) : fallback;
};
const cleanStoredBarcode = (value: string) => value.trim().replace(/^\s*GLV-/i, "").trim();
const barcodeKey = (value: string) => cleanStoredBarcode(value).toLowerCase().replace(/[^a-z0-9]/g, "");
const newBatchId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

export async function saveWarehouseBatch(fd: FormData) {
  await guard(["super", "warehouse"]);
  const batches = await getWarehouseBatches();
  const id = String(fd.get("batchId") || newBatchId());
  const afterBatchId = String(fd.get("afterBatchId") || "");
  const productId = nonNegative(fd.get("productId"));
  const previous = batches.find((batch) => batch.id === id);
  const rawBarcode = cleanStoredBarcode(String(fd.get("barcode") ?? ""));
  const batch: WarehouseBatch = {
    id, productId,
    barcode: (rawBarcode || cleanStoredBarcode(previous?.barcode || "") || (productId ? String(productId) : newBatchId())).slice(0, 100),
    title: String(fd.get("title") || previous?.title || "Untitled product").slice(0, 240),
    image: String(fd.get("image") || previous?.image || ""),
    boxes: nonNegative(fd.get("boxes")),
    unitsPerBox: Math.max(1, nonNegative(fd.get("unitsPerBox"), 1)),
    looseUnits: nonNegative(fd.get("looseUnits")),
    expiry: String(fd.get("expiry") || "").slice(0, 10),
    costPrice: String(fd.get("costPrice") || "") === "" ? null : Math.max(0, Math.round(Number(fd.get("costPrice")) * 100)),
  };
  let next: WarehouseBatch[];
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
  if (productId) {
    await syncWarehouseStock(productId, next);
    const economics = await getProductEconomics();
    economics[productId] = { ...economics[productId], costPrice: batch.costPrice };
    await saveProductEconomics(economics);
  }
  if (previous?.productId && previous.productId !== productId) await syncWarehouseStock(previous.productId, next);
  revalidatePath("/", "layout"); revalidatePath("/admin", "page");
}

export async function duplicateWarehouseBatch(sourceId: string, preferredId?: string): Promise<{ batch: WarehouseBatch | null; batches: WarehouseBatch[] }> {
  await guard(["super", "warehouse"]);
  const batches = await getWarehouseBatches();
  const sourceIndex = batches.findIndex((item) => item.id === sourceId);
  if (sourceIndex < 0) return { batch: null, batches };
  const source = batches[sourceIndex];
  const cloneId = preferredId && !batches.some((item) => item.id === preferredId) ? preferredId : newBatchId();
  const clone: WarehouseBatch = {
    id: cloneId,
    productId: source.productId,
    barcode: cleanStoredBarcode(source.barcode) || (source.productId ? String(source.productId) : cloneId),
    title: source.title,
    image: source.image,
    boxes: 0,
    unitsPerBox: Math.max(1, source.unitsPerBox || 1),
    looseUnits: 0,
    expiry: "",
    costPrice: source.costPrice,
  };
  const next = [...batches];
  next.splice(sourceIndex + 1, 0, clone);
  await saveWarehouseBatches(next);
  if (clone.productId) await syncWarehouseStock(clone.productId, next);
  revalidatePath("/", "layout"); revalidatePath("/admin", "page");
  return { batch: clone, batches: next };
}

export async function deleteWarehouseBatch(fd: FormData) {
  await guard(["super", "warehouse"]);
  const id = String(fd.get("batchId") || "");
  const batches = await getWarehouseBatches();
  const previous = batches.find((batch) => batch.id === id);
  const next = batches.filter((batch) => batch.id !== id);
  await saveWarehouseBatches(next);
  if (previous?.productId) await syncWarehouseStock(previous.productId, next);
  revalidatePath("/", "layout"); revalidatePath("/admin", "page");
}

export async function pullWarehouseProducts(): Promise<{ added: number; synced: number; total: number; batches: WarehouseBatch[] }> {
  await guard(["super", "warehouse"]);
  const [storeProducts, rawBatches, economics] = await Promise.all([getAllProducts(), getWarehouseBatches(), getProductEconomics()]);
  const batches = rawBatches.map((batch) => ({ ...batch, barcode: cleanStoredBarcode(batch.barcode) }));
  const byProductId = new Map<number, WarehouseBatch[]>();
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
      barcode: String(product.id),
      title: product.name,
      image: product.image,
      boxes: 0,
      unitsPerBox: 1,
      looseUnits: product.stock ?? 0,
      expiry: "",
      costPrice: economics[product.id]?.costPrice ?? null,
    });
    added += 1;
  }
  await saveWarehouseBatches(batches);
  await Promise.all(storeProducts.map((product) => syncWarehouseStock(product.id, batches)));
  revalidatePath("/", "layout"); revalidatePath("/admin", "page");
  return { added, synced, total: storeProducts.length, batches };
}

export async function quickWarehouseAdd(fd: FormData) {
  await guard(["super", "warehouse"]);
  const batches = await getWarehouseBatches();
  const barcode = cleanStoredBarcode(String(fd.get("barcode") || ""));
  const title = String(fd.get("title") || "").trim();
  const boxes = nonNegative(fd.get("boxes"));
  const unitsPerBox = Math.max(1, nonNegative(fd.get("unitsPerBox"), 1));
  const looseUnits = nonNegative(fd.get("looseUnits"));
  const units = boxes * unitsPerBox + looseUnits;
  const productId = nonNegative(fd.get("productId"));
  const existing = batches.find((batch) => barcodeKey(batch.barcode) === barcodeKey(barcode) && barcodeKey(barcode));
  if (existing) {
    existing.looseUnits += units;
    if (title) existing.title = title;
  } else {
    const product = productId ? (await getAllProducts()).find((item) => item.id === productId) : undefined;
    batches.push({ id: newBatchId(), productId, barcode: barcode || (productId ? String(productId) : newBatchId()), title: title || product?.name || "New warehouse item", image: product?.image || "", boxes, unitsPerBox, looseUnits, expiry: String(fd.get("expiry") || ""), costPrice: String(fd.get("costPrice") || "") === "" ? product ? (await getProductEconomics())[productId]?.costPrice ?? null : null : Math.max(0, Math.round(Number(fd.get("costPrice")) * 100)) });
  }
  await saveWarehouseBatches(batches);
  if (existing?.productId) await syncWarehouseStock(existing.productId, batches);
  else if (productId) await syncWarehouseStock(productId, batches);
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
  await guard(["super", "warehouse"]);
  const text = String(fd.get("invoiceText") || "").slice(0, 250000);
  const rows = parseSupplierText(text);
  const [rawBatches, storeProducts, economics] = await Promise.all([getWarehouseBatches(), getAllProducts(), getProductEconomics()]);
  const batches = rawBatches.map((batch) => ({ ...batch, barcode: cleanStoredBarcode(batch.barcode) }));
  let created = 0; let updated = 0; const touched = new Set<number>();
  for (const row of rows) {
    const cleanedRowBarcode = cleanStoredBarcode(row.barcode);
    const key = barcodeKey(cleanedRowBarcode);
    const existing = batches.find((batch) => key && barcodeKey(batch.barcode) === key);
    const product = storeProducts.find((item) => key === barcodeKey(String(item.id)) || (row.title && item.name.toLowerCase() === row.title.toLowerCase()));
    if (existing) {
      existing.looseUnits += row.boxes * row.unitsPerBox + row.looseUnits;
      if (row.costPrice !== null) existing.costPrice = row.costPrice;
      if (row.expiry) existing.expiry = row.expiry;
      if (row.title) existing.title = row.title;
      if (!existing.image && product?.image) existing.image = product.image;
      if (existing.productId) touched.add(existing.productId);
      updated++;
    } else {
      const productId = product?.id ?? 0;
      batches.push({ id: newBatchId(), productId, barcode: cleanedRowBarcode || (product ? String(product.id) : newBatchId()), title: row.title || product?.name || "Supplier item", image: product?.image || "", boxes: row.boxes, unitsPerBox: row.unitsPerBox, looseUnits: row.looseUnits, expiry: row.expiry, costPrice: row.costPrice ?? (productId ? economics[productId]?.costPrice ?? null : null) });
      if (productId) touched.add(productId);
      created++;
    }
  }
  await saveWarehouseBatches(batches);
  await Promise.all([...touched].map((id) => syncWarehouseStock(id, batches)));
  revalidatePath("/", "layout"); revalidatePath("/admin", "page");
  return { created, updated, total: rows.length, batches };
}
