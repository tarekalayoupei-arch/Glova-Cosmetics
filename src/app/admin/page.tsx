import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { enquiries, orders, subscribers } from "@/db/schema";
import { getAllProducts } from "@/lib/products";
import { getSettings } from "@/lib/settings";
import { isAdmin, isAdminConfigured } from "@/lib/admin-auth";
import { LEAD_STAGES, ORDER_STATUSES, buildCustomers, companyOf, dashboard, getLeadMeta, getOrderMeta, getPromos, leadStage, orderLines, orderPayment, orderStatus, phoneOf } from "@/lib/operations";
import { deleteProduct, duplicateProduct, login, saveProduct } from "./actions";
import AdminShell from "./AdminShell";
import type { SearchItem } from "./AdminShell";
import ExportCsv from "./ExportCsv";
import ImageInput from "./ImageInput";
import Crm from "./Crm";
import type { LeadView } from "./Crm";
import OrdersModule from "./OrdersModule";
import type { OrderView } from "./OrdersModule";
import Overview from "./Overview";
import ProductsManager from "./ProductsManager";
import type { ProductRow } from "./ProductsManager";
import Promotions from "./Promotions";
import SettingsModule from "./SettingsModule";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Glova Admin", robots: { index: false, follow: false } };

const inp = "w-full border border-[#dfc1b5] rounded-lg px-3 py-2 text-sm bg-white";
const TABS = ["overview", "orders", "crm", "products", "promotions", "subscribers", "settings"];

export default async function Admin({ searchParams }: { searchParams: Promise<{ tab?: string; saved?: string; edit?: string; login?: string }> }) {
  const params = await searchParams;
  const configured = isAdminConfigured();
  if (!(await isAdmin())) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#fdf0eb] px-5">
        <section className="w-full max-w-sm space-y-4 rounded-2xl border border-[#dfc1b5] bg-white p-8 shadow-sm">
          <img src="/images/glova-logo.png" alt="Glova Cosmetics" className="mx-auto h-14 object-contain" />
          <h1 className="text-center font-serif text-3xl italic text-[#2e1520]">Admin Login</h1>
          {configured ? (
            <form action={login} className="space-y-4">
              <label className="block space-y-2 text-sm"><span>Password</span><input name="password" type="password" autoComplete="current-password" className={inp} required maxLength={1024} /></label>
              {params.login === "invalid" && <p role="alert" className="text-sm text-rose-800">Incorrect password.</p>}
              <button className="w-full rounded-lg bg-[#2e1520] py-2.5 text-sm text-white">Sign in</button>
            </form>
          ) : <p className="text-center text-sm">Admin sign-in is not configured on this deployment.</p>}
          <p className="text-center text-xs"><a href="/" className="text-[#9a5d52] underline underline-offset-4">Back to the website</a></p>
        </section>
      </main>
    );
  }

  // Old links keep working: policies now live in System Settings and enquiries in CRM & Leads.
  const requested = params.tab ?? "overview";
  const tab = requested === "policies" ? "settings" : requested === "enquiries" ? "crm" : TABS.includes(requested) ? requested : "overview";
  const editId = params.edit ? Number(params.edit) : undefined;
  const [s, productList, orderRows, enquiryRows, subscriberRows, promos, orderMeta, leadMeta] = await Promise.all([
    getSettings(),
    getAllProducts(),
    db.select().from(orders).orderBy(desc(orders.createdAt)),
    db.select().from(enquiries).orderBy(desc(enquiries.createdAt)),
    db.select().from(subscribers).orderBy(desc(subscribers.createdAt)),
    getPromos(),
    getOrderMeta(),
    getLeadMeta(),
  ]);

  const stats = dashboard(orderRows, orderMeta, productList, enquiryRows, leadMeta);
  const customers = buildCustomers(orderRows, enquiryRows, orderMeta);
  const aed = (fils: number) => `${s.currency}${(fils / 100).toFixed(2)}`;
  const orderViews: OrderView[] = orderRows.map((row) => ({
    id: row.id, name: row.name, email: row.email, address: row.address, phone: phoneOf(row.address), total: row.total, createdAt: row.createdAt.toISOString(),
    payment: orderPayment(row, orderMeta), status: orderStatus(row, orderMeta), promo: orderMeta[row.id]?.promo ?? "", notes: orderMeta[row.id]?.notes ?? [], items: orderLines(row),
  }));
  const leadViews: LeadView[] = enquiryRows.map((row) => ({
    id: row.id, name: row.name, email: row.email, phone: row.phone, type: row.type, subject: row.subject, message: row.message, company: companyOf(row),
    createdAt: row.createdAt.toISOString(), stage: leadStage(row, leadMeta), notes: leadMeta[row.id]?.notes ?? [],
  }));
  const rows: ProductRow[] = productList.map((product) => ({ id: product.id, name: product.name, nameAr: product.nameAr, brand: product.brand, category: product.category, size: product.size, description: product.description, price: product.price, stock: product.stock, visible: product.visible, featured: product.featured, badge: product.badge, image: product.image }));
  const editing = productList.find((product) => product.id === editId);

  const index: SearchItem[] = [
    ...orderViews.map((order) => ({ type: "Order" as const, label: `Order #${order.id} · ${order.name}`, hint: `${aed(order.total)} · ${order.status}`, href: `/admin?tab=orders&q=${encodeURIComponent(`#${order.id}`)}` })),
    ...productList.map((product) => ({ type: "Product" as const, label: product.name, hint: `${product.brand || product.category} · ${aed(product.price)}`, href: `/admin?tab=products&edit=${product.id}` })),
    ...customers.map((customer) => ({ type: "Customer" as const, label: customer.name || customer.email, hint: `${customer.orders} orders · ${aed(customer.spend)}`, href: "/admin?tab=crm" })),
    ...leadViews.map((lead) => ({ type: "Lead" as const, label: lead.company || lead.name, hint: lead.subject, href: `/admin?tab=crm&q=${encodeURIComponent(lead.company || lead.name)}` })),
  ].sort((a, b) => a.label.localeCompare(b.label));

  return (
    <AdminShell brandName={s.brandName} tab={tab} badges={{ orders: stats.newOrders, leads: stats.newLeads, stock: stats.lowStock.length }} index={index}>
      {params.saved && <div className="mb-4 rounded-xl border border-[#bfe0c8] bg-[#e9f6ee] px-4 py-3 text-sm text-[#1d5634]">Saved successfully ✓</div>}
      {tab === "overview" && <Overview stats={stats} currency={s.currency} />}
      {tab === "orders" && <OrdersModule orders={orderViews} currency={s.currency} whatsapp={s.whatsapp} statuses={ORDER_STATUSES} />}
      {tab === "crm" && <Crm customers={customers} leads={leadViews} currency={s.currency} whatsapp={s.whatsapp} stages={LEAD_STAGES} />}
      {tab === "promotions" && <Promotions promos={promos} currency={s.currency} />}
      {tab === "subscribers" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div><h1 className="font-serif text-4xl italic text-[#9a5d52]">Subscribers</h1><p className="mt-1 text-sm text-[#6b5a56]">{subscriberRows.length} people in the Glova Club.</p></div>
            <ExportCsv filename="glova-subscribers.csv" rows={[["Email", "Joined"], ...subscriberRows.map((row) => [row.email, row.createdAt.toISOString().slice(0, 10)])]} label="Export CSV" />
          </div>
          <ul className="divide-y divide-[#f1e4df] rounded-2xl border border-[#dfc1b5]/60 bg-white shadow-xs">
            {subscriberRows.length === 0 && <li className="p-8 text-center text-sm text-[#6b5a56]">No subscribers yet</li>}
            {subscriberRows.map((row) => <li key={row.id} className="flex justify-between gap-3 px-4 py-[var(--cell)] text-sm"><span>{row.email}</span><span className="text-xs text-[#6b5a56]">{row.createdAt.toLocaleDateString("en-AE")}</span></li>)}
          </ul>
        </div>
      )}
      {tab === "products" && (
        <div className="space-y-5">
          <details open={!!editing} className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-5 shadow-xs">
            <summary className="cursor-pointer font-serif text-2xl italic text-[#9a5d52]">{editing ? `Edit product #${editing.id}` : "Add a product"}</summary>
            <form action={saveProduct} key={editing?.id ?? "new"} className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              <input type="hidden" name="id" defaultValue={editing?.id ?? ""} />
              <input name="brand" placeholder="Brand (e.g. ANUA, MEDICUBE, TOCOBO)" defaultValue={editing?.brand} className={inp} required />
              <input name="name" placeholder="Product name" defaultValue={editing?.name} className={inp} required />
              <input name="nameAr" placeholder="Product name (Arabic) — optional" defaultValue={editing?.nameAr ?? ""} dir="rtl" lang="ar" className={`${inp} text-end`} />
              <input name="size" placeholder="Type & size (e.g. Serum · 30 ml)" defaultValue={editing?.size} className={inp} />
              <input name="category" placeholder="Category (e.g. Serums & Ampoules)" defaultValue={editing?.category} className={inp} required />
              <input name="badge" placeholder="Badge (e.g. Bestseller, New)" defaultValue={editing?.badge} className={inp} />
              <textarea name="description" placeholder="Description" defaultValue={editing?.description} rows={3} className={inp} required />
              <textarea name="descriptionAr" placeholder="Description (Arabic) — optional, leave blank to translate automatically" defaultValue={editing?.descriptionAr ?? ""} rows={3} dir="rtl" lang="ar" className={`${inp} text-end`} />
              <div className="flex gap-2">
                <input name="price" type="number" step="0.01" min="0" placeholder="Price" defaultValue={editing ? editing.price / 100 : ""} className={inp} required />
                <input name="rating" type="number" step="0.1" min="0" max="5" placeholder="Rating" defaultValue={editing?.rating ?? 4.8} className={inp} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-xs"><span>Stock (blank = not tracked)</span><input name="stock" type="number" min="0" step="1" placeholder="Blank = not tracked" defaultValue={editing?.stock ?? ""} className={inp} /></label>
                <label className="space-y-1 text-xs"><span>Sort order</span><input name="sortOrder" type="number" step="1" defaultValue={editing?.sortOrder ?? 0} className={inp} /></label>
              </div>
              <div className="flex flex-wrap gap-4 rounded-lg bg-[#fdf0eb] p-3 text-xs">
                <label className="flex items-center gap-2"><input type="checkbox" name="visible" defaultChecked={editing?.visible ?? true} className="accent-[#9a5d52]" /> Visible on website</label>
                <label className="flex items-center gap-2"><input type="checkbox" name="featured" defaultChecked={editing?.featured ?? false} className="accent-[#9a5d52]" /> Featured product</label>
              </div>
              <ImageInput name="image" label="Product photo URL" defaultValue={editing?.image ?? ""} placeholder="Image URL or upload" required />
              <ImageInput name="lifestyleImage" label="Lifestyle photo (woman using the product)" defaultValue={editing?.lifestyleImage ?? ""} placeholder="Lifestyle photo URL or upload (optional)" />
              <div className="flex flex-wrap items-center gap-2 md:col-span-2 xl:col-span-3">
                <button className="rounded-full bg-[#2e1520] px-6 py-2.5 text-sm font-medium text-white">{editing ? "Update product" : "Add product"}</button>
                {editing && <a href="/admin?tab=products" className="rounded-full border border-[#dfc1b5] px-5 py-2.5 text-sm">Cancel</a>}
                {editing && <form action={duplicateProduct} className="inline"><input type="hidden" name="id" value={editing.id} /><button className="px-4 py-2.5 text-sm text-[#4a2535] underline underline-offset-4">Duplicate</button></form>}
                {editing && <form action={deleteProduct} className="inline"><input type="hidden" name="id" value={editing.id} /><button className="px-2 py-2.5 text-sm text-rose-700 underline underline-offset-4">Delete</button></form>}
              </div>
            </form>
          </details>
          <ProductsManager list={rows} currency={s.currency} />
        </div>
      )}
      {tab === "settings" && <SettingsModule s={s} />}
    </AdminShell>
  );
}
