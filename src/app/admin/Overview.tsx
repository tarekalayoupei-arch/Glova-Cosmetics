import type { Dashboard } from "@/lib/operations";
import { quickEditProduct } from "./actions";

function Card({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-5 shadow-xs">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9a5d52]">{label}</p>
      <p className="mt-2 font-serif text-3xl italic text-[#2e1520]">{value}</p>
      <p className="mt-1 text-xs text-[#6b5a56]">{note}</p>
    </div>
  );
}

const panel = "rounded-2xl border border-[#dfc1b5]/60 bg-white p-5 shadow-xs";
const input = "w-full rounded-lg border border-[#dfc1b5] bg-white px-3 py-2 text-sm";

export default function Overview({ stats, currency, canViewProfit = true }: { stats: Dashboard; currency: string; canViewProfit?: boolean }) {
  const money = (fils: number) => `${currency}${Math.round(fils / 100).toLocaleString("en-US")}`;
  const sold = stats.card + stats.cod;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-4xl italic text-[#9a5d52]">Overview</h1>
        <p className="mt-1 text-sm text-[#6b5a56]">Live figures from your orders, enquiries and stock.</p>
      </div>
      <div className={`grid grid-cols-2 gap-4 ${canViewProfit ? "xl:grid-cols-6" : "xl:grid-cols-5"}`}>
        <Card label="Total revenue" value={money(stats.revenue)} note={`${stats.orders} active orders`} />
        <Card label="Avg. order value" value={money(stats.aov)} note="Per active order" />
        <Card label="Fulfillment rate" value={`${stats.fulfillment}%`} note="Delivered of active orders" />
        <Card label="Active SKUs" value={String(stats.skus)} note="Products visible in the shop" />
        <Card label="Unread leads" value={String(stats.newLeads)} note="New B2B and customer leads" />
        {canViewProfit && <Card label="Estimated Net Profit" value={money(stats.netProfit)} note="After product cost, before overheads" />}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={panel} aria-labelledby="top-sellers">
          <h2 id="top-sellers" className="font-serif text-2xl italic text-[#9a5d52]">Top 5 best-selling products</h2>
          <ol className="mt-4 space-y-3">
            {stats.top.map((item, index) => (
              <li key={item.name} className="flex items-center gap-3 text-sm">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#2e1520] text-xs font-semibold text-white">{index + 1}</span>
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                <span className="shrink-0 text-[#6b5a56]">{item.qty} sold</span>
              </li>
            ))}
          </ol>
          {stats.top.length === 0 && <p className="mt-4 text-sm text-[#6b5a56]">No orders yet. Best sellers appear after the first order.</p>}
        </section>
        <section className={panel} aria-labelledby="payment-split">
          <h2 id="payment-split" className="font-serif text-2xl italic text-[#9a5d52]">Payment method split</h2>
          <div className="mt-5 space-y-5">
            {([["Card / Apple Pay", stats.card, "bg-[#9a5d52]"], ["Cash on Delivery", stats.cod, "bg-[#2e1520]"]] as const).map(([label, count, tone]) => (
              <div key={label}>
                <div className="mb-1.5 flex justify-between text-sm"><span>{label}</span><span className="font-medium">{count ? `${count} · ${Math.round((count / sold) * 100)}%` : "0"}</span></div>
                <div className="h-2.5 overflow-hidden rounded-full bg-[#f1e4df]">
                  <div className={`h-full rounded-full ${tone}`} style={{ width: `${count && sold ? (count / sold) * 100 : 0}%` }} />
                </div>
              </div>
            ))}
          </div>
          {sold === 0 && <p className="mt-4 text-sm text-[#6b5a56]">No paid orders yet.</p>}
        </section>
      </div>
      <section className={panel} aria-labelledby="low-stock">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="low-stock" className="font-serif text-2xl italic text-[#9a5d52]">Warehouse: low stock & out of stock</h2>
            <p className="mt-1 text-xs text-[#6b5a56]">Products with 10 or fewer units. Type a new stock level and press Enter to restock.</p>
          </div>
          <span className="rounded-full bg-[#f3e7c9] px-3 py-1 text-xs font-medium text-[#5b4310]">{stats.lowStock.length} to review</span>
        </div>
        {stats.lowStock.length === 0 ? (
          <p className="mt-4 text-sm text-[#6b5a56]">Every tracked product has more than 5 units.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="text-[11px] uppercase tracking-wider text-[#9a5d52]">
                <tr><th className="px-3 py-2 font-semibold">Product</th><th className="px-3 py-2 font-semibold">Status</th><th className="px-3 py-2 font-semibold">Restock</th></tr>
              </thead>
              <tbody>
                {stats.lowStock.map((product) => (
                  <tr key={product.id} className="border-t border-[#f1e4df]">
                    <td className="px-3 py-[var(--cell)]">{product.name}</td>
                    <td className="px-3 py-[var(--cell)]">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${product.stock === 0 ? "bg-[#f6dcd8] text-[#8a2f25]" : "bg-[#f3e7c9] text-[#5b4310]"}`}>{product.stock === 0 ? "Out of stock" : `${product.stock} left`}</span>
                    </td>
                    <td className="px-3 py-[var(--cell)]">
                      <form action={quickEditProduct} className="flex items-center gap-2">
                        <input type="hidden" name="id" value={product.id} />
                        <input type="hidden" name="field" value="stock" />
                        <input name="value" type="number" min="0" step="1" defaultValue={product.stock ?? 0} aria-label={`New stock for ${product.name}`} className={`${input} w-24`} />
                        <button className="rounded-full bg-[#2e1520] px-4 py-2 text-xs font-medium text-white transition hover:opacity-90">Restock</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
