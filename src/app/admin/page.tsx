import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { enquiries, orders, settings, subscribers } from "@/db/schema";
import { getAllProducts } from "@/lib/products";
import { getSettings } from "@/lib/settings";
import { getAdminActor, isAdminConfigured } from "@/lib/admin-auth";
import { canAccess } from "@/lib/team";
import { listStaff } from "@/lib/team";
import { LEAD_STAGES, ORDER_STATUSES, buildCustomers, companyOf, dashboard, getLeadMeta, getOrderMeta, getPromos, getSubscriberMeta, leadStage, orderLines, orderPayment, orderStatus, phoneOf, SUBSCRIBER_STATUSES, getProductEconomics, getAuditLog, getWarehouseBatches, getReviews, type ProductEconomics } from "@/lib/operations";
import { deleteProduct, duplicateProduct, saveProduct } from "./actions";
import AdminLoginPortal from "./AdminLoginPortal";
import AdminShell from "./AdminShell";
import type { SearchItem } from "./AdminShell";
import ExportCsv from "./ExportCsv";
import ImageInput from "./ImageInput";
import Crm from "./Crm";
import type { LeadView } from "./Crm";
import OrdersModule from "./OrdersModule";
import type { OrderView } from "./OrdersModule";
import Overview from "./Overview";
import type { OverviewProductMeta } from "./Overview";
import ProductsManager from "./ProductsManager";
import type { ProductRow } from "./ProductsManager";
import Promotions from "./Promotions";
import SettingsModule from "./SettingsModule";
import WarehouseInventory from "./WarehouseInventory";
import WholesaleCatalog from "./WholesaleCatalog";
import ReviewsPanel from "./ReviewsPanel";
import SubscribersManager from "./SubscribersManager";
import ProductGallery from "./ProductGallery";
import TeamManager from "./TeamManager";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Glova Admin", robots: { index: false, follow: false } };

const inp = "w-full border border-[#dfc1b5] rounded-lg px-3 py-2 text-sm bg-white";
const TABS = ["overview", "orders", "crm", "products", "reviews", "warehouse", "wholesale", "promotions", "subscribers", "team", "settings"];

export default async function Admin({ searchParams }: { searchParams: Promise<{ tab?: string; saved?: string; edit?: string; login?: string; mode?: string; delete?: string }> }) {
  const params = await searchParams;
  const configured = isAdminConfigured();
  const actor = await getAdminActor();
  if (!actor) {
    const activeStaff = (await listStaff())
      .filter((member) => member.active)
      .map(({ id, name, email, role }) => ({ id, name, email, role }));
    const initialTab = params.mode === "staff" || params.login === "staff_invalid" ? "staff" : "admin";
    const errorMessage =
      params.login === "invalid"
        ? "Incorrect administrator password. Please verify your credentials and try again."
        : params.login === "staff_invalid"
          ? "Invalid or disabled staff account / PIN. Please verify and try again."
          : "";
    return (
      <AdminLoginPortal
        configured={configured}
        staff={activeStaff}
        initialTab={initialTab}
        error={errorMessage}
      />
    );
  }

  // Confirmed delete links from the WMS actions column; only Super Admin may permanently delete an order.
  if (params.delete) {
    const id = Number(params.delete);
    if (actor.role === "super" && Number.isSafeInteger(id) && id > 0) await db.delete(orders).where(eq(orders.id, id)); // super only: guests never reach this
    redirect("/admin?tab=orders");
  }

  // Guest preview: the visitor sees every screen populated normally, while internal cost/margin data and
  // real customer contact details are replaced with neutral sample values. All writes are sandboxed in
  // actions.ts, so nothing can change.
  const preview = actor.role === "guest";
  const fullView = actor.role === "super" || preview;

  // Old links keep working: policies now live in System Settings and enquiries in CRM & Leads.
  const requested = params.tab ?? (actor.role === "warehouse" ? "orders" : actor.role === "b2b" ? "crm" : "overview");
  const candidate = requested === "policies" ? "settings" : requested === "enquiries" ? "crm" : TABS.includes(requested) ? requested : "overview";
  const allowed = candidate === "warehouse" ? actor.role !== "b2b" : candidate === "wholesale" ? actor.role !== "warehouse" : candidate === "team" ? actor.role === "super" : canAccess(actor.role, candidate);
  const tab = allowed ? candidate : actor.role === "warehouse" ? "orders" : actor.role === "b2b" ? "crm" : "overview";
  const editId = params.edit ? Number(params.edit) : undefined;
  // Batches are re-read on every render (dynamic page, no cache) so freshly scanned parcels are never stale.
  const [s, productList, orderRows, enquiryRows, subscriberRows, promos, orderMeta, leadMeta, subscriberMeta, economics, staff, audit, warehouseBatches, catalogMetaRows, reviewRows] = await Promise.all([
    getSettings(),
    getAllProducts(),
    db.select().from(orders).orderBy(desc(orders.createdAt)),
    db.select().from(enquiries).orderBy(desc(enquiries.createdAt)),
    db.select().from(subscribers).orderBy(desc(subscribers.createdAt)),
    getPromos(),
    getOrderMeta(),
    getLeadMeta(),
    getSubscriberMeta(),
    getProductEconomics(),
    actor.role === "super" ? listStaff() : Promise.resolve([]),
    actor.role === "super" ? getAuditLog() : Promise.resolve([]),
    getWarehouseBatches(),
    db.select().from(settings).where(eq(settings.id, 41)).catch(() => []),
    getReviews(),
  ]);

  let productMeta: Record<number, OverviewProductMeta> = {};
  try {
    const rawMeta = catalogMetaRows[0]
      ? (JSON.parse(catalogMetaRows[0].data) as { products?: Record<string, OverviewProductMeta> }).products
      : undefined;
    if (rawMeta && typeof rawMeta === "object") {
      productMeta = Object.fromEntries(
        Object.entries(rawMeta)
          .map(([k, v]) => [Number(k), v] as const)
          .filter(([k]) => Number.isFinite(k) && k > 0),
      );
    }
  } catch {
    productMeta = {};
  }

  const stats = dashboard(orderRows, orderMeta, productList, enquiryRows, leadMeta, actor.role === "super" ? economics : {});
  const customers = buildCustomers(orderRows, enquiryRows, orderMeta);
  const aed = (fils: number) => `${s.currency}${(fils / 100).toFixed(2)}`;
  const orderViews: OrderView[] = orderRows.map((row) => ({
    id: row.id,
    name: preview ? "Sample Client" : row.name,
    email: preview ? "sample.client@example.com" : row.email,
    address: preview ? "Sample Client · Building ••••, Business Bay, Dubai, UAE" : row.address,
    phone: preview ? "•••• •••" : phoneOf(row.address),
    total: row.total, createdAt: row.createdAt.toISOString(),
    payment: orderPayment(row, orderMeta), status: orderStatus(row, orderMeta), promo: orderMeta[row.id]?.promo ?? "", notes: orderMeta[row.id]?.notes ?? [], items: orderLines(row).map((line) => ({ ...line, image: productList.find((product) => product.id === line.id)?.image || "" })), courier: orderMeta[row.id]?.courier ?? "", awb: orderMeta[row.id]?.awb ?? "",
  }));
  const leadViews: LeadView[] = enquiryRows.map((row) => ({
    id: row.id, name: preview ? "Sample Client" : row.name, email: preview ? "sample.client@example.com" : row.email, phone: preview ? "" : row.phone, type: row.type, subject: row.subject, message: preview ? "Sample enquiry message for the interactive preview." : row.message, company: preview ? "Sample Client Trading" : companyOf(row),
    createdAt: row.createdAt.toISOString(), stage: leadStage(row, leadMeta), notes: leadMeta[row.id]?.notes ?? [],
  }));
  const rows: ProductRow[] = productList.map((product) => ({ id: product.id, name: product.name, nameAr: product.nameAr, brand: product.brand, category: product.category, size: product.size, description: product.description, price: product.price, stock: product.stock, visible: product.visible, featured: product.featured, badge: product.badge, image: product.image, ...(!preview && actor.role === "super" ? { costPrice: economics[product.id]?.costPrice ?? null, wholesalePrice: economics[product.id]?.wholesalePrice ?? null, wholesaleMoq: economics[product.id]?.wholesaleMoq ?? null } : {}) }));
  const editing = productList.find((product) => product.id === editId);
  const wholesaleItems = productList.map((product) => ({ id: product.id, name: product.name, brand: product.brand, size: product.size, image: product.image, price: product.price, stock: product.stock, costPrice: preview ? null : economics[product.id]?.costPrice ?? null, wholesalePrice: preview ? null : economics[product.id]?.wholesalePrice ?? null, wholesaleMoq: preview ? null : economics[product.id]?.wholesaleMoq ?? null }));
  const costs = actor.role === "super" && !preview ? Object.fromEntries(Object.entries(economics).filter(([, value]) => value.costPrice != null).map(([id, value]) => [id, value.costPrice as number])) : {};
  // Guest preview: warehouse batch cost prices are stripped server-side, so no warehouse / rate-card
  // screen (or Excel export built from them) can ever surface a unit cost or stock valuation.
  const visibleBatches = preview ? warehouseBatches.map((batch) => ({ ...batch, costPrice: null })) : warehouseBatches;

  const index: SearchItem[] = [
    ...orderViews.map((order) => ({ type: "Order" as const, label: `Order #${order.id} · ${order.name}`, hint: `${aed(order.total)} · ${order.status}`, href: `/admin?tab=orders&q=${encodeURIComponent(`#${order.id}`)}` })),
    ...productList.map((product) => ({ type: "Product" as const, label: product.name, hint: `${product.brand || product.category} · ${aed(product.price)}`, href: `/admin?tab=products&edit=${product.id}` })),
    ...customers.map((customer) => ({ type: "Customer" as const, label: customer.name || customer.email, hint: `${customer.orders} orders · ${aed(customer.spend)}`, href: "/admin?tab=crm" })),
    ...leadViews.map((lead) => ({ type: "Lead" as const, label: lead.company || lead.name, hint: lead.subject, href: `/admin?tab=crm&q=${encodeURIComponent(lead.company || lead.name)}` })),
  ].sort((a, b) => a.label.localeCompare(b.label));

  return (
    <AdminShell lowStockAlert={s.adminLowStockBanner !== "false"} actor={actor} brandName={s.brandName} tab={tab} badges={{ orders: stats.newOrders, leads: stats.newLeads, stock: stats.lowStock.length, reviews: reviewRows.length }} index={index}>
      {params.saved && <div className="mb-4 rounded-xl border border-[#bfe0c8] bg-[#e9f6ee] px-4 py-3 text-sm text-[#1d5634]">Saved successfully ✓</div>}
      {tab === "overview" && (
        <Overview
          stats={stats}
          currency={s.currency}
          isGuest={preview}
          canViewProfit={actor.role === "super" && !preview && s.adminProfitDisplay !== "false"}
          orders={orderViews}
          products={rows}
          batches={visibleBatches}
          leads={leadViews}
          costs={costs}
          productMeta={productMeta}
        />
      )}
      {tab === "orders" && <OrdersModule orders={orderViews} currency={s.currency} statuses={ORDER_STATUSES} costs={costs} isGuest={preview} canViewProfit={actor.role === "super" && !preview && s.adminProfitDisplay !== "false"} canDelete={actor.role === "super"} strictPrintLock={s.adminStrictPrintLock !== "false"} />}
      {tab === "crm" && <Crm customers={customers} leads={leadViews} currency={s.currency} stages={LEAD_STAGES} wholesaleItems={wholesaleItems} />}
      {/* Dedicated Reviews workspace: view, filter and delete verified-buyer reviews.
          Guest preview renders the same panel read-only (deletion is blocked server-side too).
          No extra props are needed: ReviewsPanel recognises the dedicated `reviews` tab and opens
          expanded with the review list already loaded. */}
      {tab === "reviews" && <ReviewsPanel products={rows} isGuest={preview} />}
      {tab === "promotions" && <Promotions promos={promos} currency={s.currency} />}
      {tab === "subscribers" && (
        <SubscribersManager
          subscribers={subscriberRows.map((row) => ({ id: row.id, email: row.email, joined: row.createdAt.toISOString().slice(0, 10) }))}
          meta={subscriberMeta}
          statuses={SUBSCRIBER_STATUSES}
        />
      )}
      {tab === "products" && fullView && (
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
              {editing ? (
                <ProductGallery key={editing.id} productId={editing.id} images={editing.gallery} />
              ) : (
                <p className="text-xs text-[#6b5a56] md:col-span-2 xl:col-span-3">Save the new product first. You can then add more photos to its gallery.</p>
              )}
              <div className="flex flex-wrap items-center gap-2 md:col-span-2 xl:col-span-3">
                <button className="rounded-full bg-[#2e1520] px-6 py-2.5 text-sm font-medium text-white">{editing ? "Update product" : "Add product"}</button>
                {editing && <a href="/admin?tab=products" className="rounded-full border border-[#dfc1b5] px-5 py-2.5 text-sm">Cancel</a>}
                {editing && <form action={duplicateProduct} className="inline"><input type="hidden" name="id" value={editing.id} /><button className="px-4 py-2.5 text-sm text-[#4a2535] underline underline-offset-4">Duplicate</button></form>}
                {editing && <form action={deleteProduct} className="inline"><input type="hidden" name="id" value={editing.id} /><button className="px-2 py-2.5 text-sm text-rose-700 underline underline-offset-4">Delete</button></form>}
              </div>
            </form>
          </details>
          <ProductsManager list={rows} currency={s.currency} lowStockAlert={s.adminLowStockBanner !== "false"} showProfit={s.adminProfitDisplay !== "false"} isGuest={preview} />
        </div>
      )}
      {tab === "products" && actor.role === "warehouse" && <WarehouseInventory list={rows} initialBatches={visibleBatches} economics={preview ? {} : economics} isGuest={preview} fefoAlerts={s.adminFefoAlerts !== "false"} barcodeQuickScan={s.adminBarcodeScan !== "false"} lowStockAlert={s.adminLowStockBanner !== "false"} />}
      {tab === "products" && actor.role === "b2b" && <WholesaleCatalog items={wholesaleItems} currency={s.currency} initialBatches={visibleBatches} isGuest={preview} />}
      {tab === "warehouse" && actor.role !== "b2b" && <WarehouseInventory list={rows} initialBatches={visibleBatches} economics={preview ? {} : economics} isGuest={preview} fefoAlerts={s.adminFefoAlerts !== "false"} barcodeQuickScan={s.adminBarcodeScan !== "false"} lowStockAlert={s.adminLowStockBanner !== "false"} />}
      {tab === "wholesale" && actor.role !== "warehouse" && <WholesaleCatalog items={wholesaleItems} currency={s.currency} initialBatches={visibleBatches} isGuest={preview} />}
      {tab === "team" && actor.role === "super" && <TeamManager staff={staff} audit={audit} />}
      {tab === "settings" && fullView && <SettingsModule s={s} staff={staff} audit={audit} isGuest={preview} />}
    </AdminShell>
  );
}
