"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { enquiries, products, subscribers } from "@/db/schema";
import { closeAdminSession, isAdmin, openAdminSession } from "@/lib/admin-auth";
import { defaultSettings, getSettings, saveSettings, type SiteSettings } from "@/lib/settings";
import { sendTestAlert } from "@/lib/notify";
import { arabicFieldsFromForm, getAllProducts, productColumns } from "@/lib/products";
import { STATUS_IDS, STAGE_IDS, getGalleries, getLeadMeta, getOrderMeta, getPromos, getSubscriberMeta, saveGalleries, saveLeadMeta, saveOrderMeta, savePromos, saveSubscriberMeta, type LeadStage, type OrderStatus, type Promo } from "@/lib/operations";

async function guard() {
  if (!(await isAdmin())) redirect("/admin");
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
const SWITCH_KEYS = ["enableOrdering", "enableCardPayment", "emailAlertsEnabled", "alertOnNewOrder", "alertOnWholesale", "alertOnBrandSupply", "alertOnContact"] as const;

/** The eight footer policy fields, editable in the dedicated Policies tab. */
const POLICY_KEYS = [
  "shippingPolicy", "shippingPolicyAr", "returnPolicy", "returnPolicyAr", "privacyPolicy", "privacyPolicyAr", "termsPolicy", "termsPolicyAr",
] as const satisfies readonly (keyof SiteSettings)[];

export async function updateSettings(fd: FormData) {
  await guard();
  // Start from what is stored and only overwrite fields this form actually sent.
  const s = await getSettings();
  for (const k of Object.keys(defaultSettings) as (keyof SiteSettings)[]) {
    // Both switches are checkboxes: an unchecked box sends nothing, so they are saved below.
    if (k === "enableOrdering" || k === "enableCardPayment") continue;
    if (fd.has(k)) s[k] = String(fd.get(k) ?? "");
  }
  // Every switch is a checkbox: an unchecked box sends nothing, so each one arrives with a "*Present" marker.
  for (const key of SWITCH_KEYS) {
    if (fd.has(`${key}Present`)) s[key] = fd.get(key) === "on" ? "true" : "false";
  }
  await saveSettings(s);
  revalidatePath("/", "layout");
  redirect("/admin?tab=settings&saved=1");
}

/** Saves only the four footer policies, leaving every other setting untouched. */
export async function updatePolicies(fd: FormData) {
  await guard();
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
  await guard();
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
  await guard();
  const id = Number(fd.get("id"));
  const [source] = await db.select(productColumns).from(products).where(eq(products.id, id)).limit(1);
  if (!source) redirect("/admin?tab=products");
  const { id: _sourceId, ...copy } = source;
  await db.insert(products).values({ ...copy, name: `${source.name} (Copy)`, visible: false, sortOrder: source.sortOrder + 1 });
  revalidatePath("/", "layout");
  redirect("/admin?tab=products&saved=1");
}
export async function deleteProduct(fd: FormData) {
  await guard();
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
export async function quickEditProduct(fd: FormData) {
  await guard();
  const id = Number(fd.get("id"));
  const field = String(fd.get("field") ?? "");
  const value = String(fd.get("value") ?? "").trim();
  if (!id) return revalidatePath("/admin", "page");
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
    revalidatePath("/", "layout");
  }
  revalidatePath("/admin", "page");
}

const listIds = (fd: FormData) => String(fd.get("ids") ?? "").split(",").map(Number).filter(Boolean);

/** Bulk actions on the catalog: show, hide, or give every selected product the same badge. */
export async function bulkProducts(fd: FormData) {
  await guard();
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
  await guard();
  const status = String(fd.get("status") ?? "");
  const targets = listIds(fd);
  if (!targets.length && Number(fd.get("id"))) targets.push(Number(fd.get("id")));
  if (STATUS_IDS.includes(status)) {
    const meta = await getOrderMeta();
    for (const id of targets) {
      meta[id] = { status: status as OrderStatus, payment: meta[id]?.payment ?? "cod", promo: meta[id]?.promo ?? "", notes: meta[id]?.notes ?? [] };
    }
    await saveOrderMeta(meta);
  }
  revalidatePath("/admin", "page");
}

export async function addOrderNote(fd: FormData) {
  await guard();
  const id = Number(fd.get("id"));
  const text = String(fd.get("text") ?? "").trim().slice(0, 500);
  if (id && text) {
    const meta = await getOrderMeta();
    meta[id] = { status: meta[id]?.status ?? "new", payment: meta[id]?.payment ?? "cod", promo: meta[id]?.promo ?? "", notes: [...(meta[id]?.notes ?? []), { text, at: new Date().toISOString() }] };
    await saveOrderMeta(meta);
  }
  revalidatePath("/admin", "page");
}

export async function setLeadStage(fd: FormData) {
  await guard();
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
  await guard();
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
  await guard();
  const id = Number(fd.get("id"));
  const status = String(fd.get("status") ?? "");
  if (["new", "contacted", "closed"].includes(status)) await db.update(enquiries).set({ status }).where(eq(enquiries.id, id));
  revalidatePath("/admin", "page");
}
export async function deleteEnquiry(fd: FormData) {
  await guard();
  const id = Number(fd.get("id"));
  await db.delete(enquiries).where(eq(enquiries.id, id));
  const meta = await getLeadMeta();
  delete meta[id];
  await saveLeadMeta(meta);
  revalidatePath("/admin", "page");
}

/** Creates a promo code, or updates the one whose original code is sent in "original". */
export async function savePromo(fd: FormData) {
  await guard();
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
  await guard();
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
  await guard();
  const code = String(fd.get("code") ?? "");
  await savePromos((await getPromos()).filter((item) => item.code !== code));
  revalidatePath("/", "layout");
  redirect("/admin?tab=promotions");
}

/** Status, tags and note of a newsletter subscriber. */
export async function setSubscriberMeta(fd: FormData) {
  await guard();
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
  await guard();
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
  await guard();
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
    galleries[id] = images;
    await saveGalleries(galleries);
    if (images[0]) await db.update(products).set({ image: images[0] }).where(eq(products.id, id));
  }
  revalidatePath("/", "layout");
  revalidatePath("/admin", "page");
}

/** Pauses or re-activates one promo code. The wanted state is sent by the button, so a double click cannot undo itself. */
export async function togglePromoAction(fd: FormData) {
  await guard();
  const code = String(fd.get("code") ?? "");
  const active = fd.get("active") === "true";
  const list = await getPromos();
  const promo = list.find((item) => item.code === code);
  if (promo) {
    promo.active = active;
    await savePromos(list);
  }
  revalidatePath("/", "layout");
  revalidatePath("/admin", "page");
}

/** Sends a sample alert to the saved notification recipient. */
export async function sendTestEmail(): Promise<{ ok: boolean; message: string }> {
  await guard();
  return sendTestAlert();
}
