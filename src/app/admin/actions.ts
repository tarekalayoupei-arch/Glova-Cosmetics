"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { enquiries, products } from "@/db/schema";
import { closeAdminSession, isAdmin, openAdminSession } from "@/lib/admin-auth";
import { defaultSettings, saveSettings, type SiteSettings } from "@/lib/settings";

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

export async function updateSettings(fd: FormData) {
  await guard();
  const s = { ...defaultSettings } as SiteSettings;
  for (const k of Object.keys(defaultSettings) as (keyof SiteSettings)[]) s[k] = String(fd.get(k) ?? "");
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
    rating: Math.min(5, Math.max(0, parseFloat(String(fd.get("rating"))) || 4.8)),
    visible: fd.get("visible") === "on",
    featured: fd.get("featured") === "on",
    stock: Number.isFinite(stock) ? stock : null,
    badge: String(fd.get("badge") ?? "").trim(),
    nameAr: String(fd.get("nameAr") ?? "").trim(),
    descriptionAr: String(fd.get("descriptionAr") ?? "").trim(),
    badgeAr: String(fd.get("badgeAr") ?? "").trim(),
    sortOrder: Math.round(Number(fd.get("sortOrder"))) || 0,
  };
}
export async function saveProduct(fd: FormData) {
  await guard();
  const id = Number(fd.get("id"));
  if (id) await db.update(products).set(productFromForm(fd)).where(eq(products.id, id));
  else await db.insert(products).values(productFromForm(fd));
  revalidatePath("/", "layout");
  redirect("/admin?tab=products&saved=1");
}
export async function duplicateProduct(fd: FormData) {
  await guard();
  const id = Number(fd.get("id"));
  const [source] = await db.select().from(products).where(eq(products.id, id)).limit(1);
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
