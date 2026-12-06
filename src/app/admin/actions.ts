"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { enquiries, products } from "@/db/schema";
import { arabicFieldsFromForm, productColumns } from "@/lib/products";
import { closeAdminSession, isAdmin, openAdminSession } from "@/lib/admin-auth";
import { defaultSettings, getSettings, saveSettings, type SiteSettings } from "@/lib/settings";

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

/** The eight footer policy fields, editable in the dedicated Policies tab. */
const POLICY_KEYS = [
  "shippingPolicy",
  "shippingPolicyAr",
  "returnPolicy",
  "returnPolicyAr",
  "privacyPolicy",
  "privacyPolicyAr",
  "termsPolicy",
  "termsPolicyAr",
] as const satisfies readonly (keyof SiteSettings)[];

export async function updateSettings(fd: FormData) {
  await guard();
  // Start from what is stored and only overwrite fields this form actually sent,
  // so fields managed by another tab (e.g. policies) are never blanked.
  const s = await getSettings();
  for (const k of Object.keys(defaultSettings) as (keyof SiteSettings)[]) {
    // Both switches are checkboxes: an unchecked box sends nothing, so they are saved below.
    if (k === "enableOrdering" || k === "enableCardPayment") continue;
    if (fd.has(k)) s[k] = String(fd.get(k) ?? "");
  }
  if (fd.has("enableOrderingPresent")) {
    s.enableOrdering = fd.get("enableOrdering") === "on" ? "true" : "false";
  }
  if (fd.has("enableCardPaymentPresent")) {
    s.enableCardPayment = fd.get("enableCardPayment") === "on" ? "true" : "false";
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
  redirect("/admin?tab=policies&saved=1");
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
  await db.delete(products).where(eq(products.id, Number(fd.get("id"))));
  revalidatePath("/", "layout");
  redirect("/admin?tab=products");
}

export async function updateEnquiryStatus(fd: FormData) {
  await guard();
  const id = Number(fd.get("id"));
  const status = String(fd.get("status") ?? "");
  if (["new", "contacted", "closed"].includes(status)) {
    await db.update(enquiries).set({ status }).where(eq(enquiries.id, id));
  }
  revalidatePath("/", "layout");
  redirect("/admin?tab=enquiries");
}
export async function deleteEnquiry(fd: FormData) {
  await guard();
  await db.delete(enquiries).where(eq(enquiries.id, Number(fd.get("id"))));
  revalidatePath("/", "layout");
  redirect("/admin?tab=enquiries");
}
