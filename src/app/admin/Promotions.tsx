import type { Promo } from "@/lib/operations";
import { deletePromo, savePromo, togglePromo } from "./actions";

const input = "w-full rounded-lg border border-[#dfc1b5] bg-white px-3 py-2 text-sm outline-none focus:border-[#9a5d52]";

export default function Promotions({ promos, currency }: { promos: Promo[]; currency: string }) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-4xl italic text-[#9a5d52]">Promotions</h1>
        <p className="mt-1 text-sm text-[#6b5a56]">Shoppers type an active code in the bag. The discount is applied before the delivery fee, and the discounted amount decides whether delivery is free.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
        <form action={savePromo} className="h-fit space-y-3 rounded-2xl border border-[#dfc1b5]/60 bg-white p-5 shadow-xs">
          <h2 className="font-serif text-2xl italic text-[#9a5d52]">Create a promo code</h2>
          <label className="block text-xs">Code<input name="code" required maxLength={24} pattern="[A-Za-z0-9-]+" title="Letters, numbers and dashes" placeholder="GLOVA10" className={`${input} mt-1 uppercase`} /></label>
          <label className="block text-xs">Discount type<select name="type" className={`${input} mt-1`}><option value="percent">Percentage off (%)</option><option value="fixed">Fixed amount off ({currency.trim()})</option></select></label>
          <label className="block text-xs">Discount value<input name="value" type="number" step="0.01" min="0.01" required className={`${input} mt-1`} /></label>
          <label className="block text-xs">Minimum order ({currency.trim()}, optional)<input name="minOrder" type="number" step="0.01" min="0" defaultValue="0" className={`${input} mt-1`} /></label>
          <button className="rounded-full bg-[#2e1520] px-5 py-2.5 text-xs font-medium text-white transition hover:opacity-90">Save promo code</button>
        </form>
        <div className="overflow-x-auto rounded-2xl border border-[#dfc1b5]/60 bg-white shadow-xs">
          <table className="w-full min-w-[640px] text-left text-[13px]">
            <thead className="bg-[#f7f1ee] text-[11px] uppercase tracking-wider text-[#9a5d52]">
              <tr><th className="px-3 py-2 font-semibold">Code</th><th className="px-3 py-2 font-semibold">Discount</th><th className="px-3 py-2 font-semibold">Minimum order</th><th className="px-3 py-2 font-semibold">Uses</th><th className="px-3 py-2 font-semibold">Status</th><th className="px-3 py-2 font-semibold">Remove</th></tr>
            </thead>
            <tbody>
              {promos.length === 0 && <tr><td colSpan={6} className="px-3 py-10 text-center text-[#6b5a56]">No promo codes yet. Create the first one on the left.</td></tr>}
              {promos.map((promo) => (
                <tr key={promo.code} className="border-t border-[#f1e4df]">
                  <td className="px-3 py-[var(--cell)] font-semibold tracking-wide">{promo.code}</td>
                  <td className="px-3 py-[var(--cell)]">{promo.type === "percent" ? `${promo.value}% off` : `${currency}${(promo.value / 100).toFixed(2)} off`}</td>
                  <td className="px-3 py-[var(--cell)] text-[#6b5a56]">{promo.minOrder ? `${currency}${(promo.minOrder / 100).toFixed(2)}` : "None"}</td>
                  <td className="px-3 py-[var(--cell)] tabular-nums">{promo.uses}</td>
                  <td className="px-3 py-[var(--cell)]">
                    <form action={togglePromo}>
                      <input type="hidden" name="code" value={promo.code} />
                      <button className={`rounded-full px-3 py-1 text-xs font-medium transition ${promo.active ? "bg-[#dcefe2] text-[#1d5634] hover:bg-[#f6dcd8] hover:text-[#8a2f25]" : "bg-[#ececec] text-[#5c5c5c] hover:bg-[#dcefe2] hover:text-[#1d5634]"}`}>{promo.active ? "Active" : "Inactive"}</button>
                    </form>
                  </td>
                  <td className="px-3 py-[var(--cell)]"><form action={deletePromo}><input type="hidden" name="code" value={promo.code} /><button className="text-xs text-[#b2453a] underline underline-offset-4">Delete</button></form></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
