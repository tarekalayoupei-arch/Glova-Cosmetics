import { orderRequestsEnabled } from "@/lib/order-requests";
import { getPromos, getReviews, reviewSummaries } from "@/lib/operations";
import { getProducts } from "@/lib/products";
import { getSettings } from "@/lib/settings";
import Store from "./Store";

export const dynamic = "force-dynamic";

/** Public maintenance screen: branded, with the e-mail address only (no phone or WhatsApp). */
function MaintenanceScreen({ message }: { message: string }) {
  const parts = message.split("|").map((part) => part.trim()).filter(Boolean);
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#faf6f4] px-6 py-16 text-[#2e1520]">
      <section className="w-full max-w-xl rounded-3xl border border-[#e8d8d2] bg-white px-8 py-12 text-center shadow-[0_24px_60px_rgba(46,21,32,0.08)] sm:px-12">
        <h1 className="font-serif text-6xl italic leading-none text-[#2e1520] sm:text-7xl">Glova</h1>
        <p className="mt-3 text-[11px] font-medium uppercase tracking-[0.2em] text-[#9a5d52]">Glova Swiss General Trading L.L.C · Dubai, UAE</p>
        <div aria-hidden="true" className="mx-auto my-8 h-px w-16 bg-[#9a5d52]" />
        <div className="space-y-4">
          {parts.map((part) => {
            const arabic = /[\u0600-\u06FF]/.test(part);
            return <p key={part} dir={arabic ? "rtl" : "ltr"} lang={arabic ? "ar" : "en"} className="text-base leading-8 text-[#2e1520]/85">{part}</p>;
          })}
        </div>
        <a href="mailto:info@glova.ae" className="mt-10 inline-block rounded-full bg-[#2e1520] px-7 py-3 text-sm font-medium text-white transition hover:bg-[#9a5d52]">info@glova.ae</a>
      </section>
    </main>
  );
}

export default async function Home() {
  const settings = await getSettings();
  if (settings.maintenanceMode === true) return <MaintenanceScreen message={settings.maintenanceMessage ?? ""} />;
  const [products, promos, reviews] = await Promise.all([getProducts(), getPromos(), getReviews()]);
  // Verified-buyer stars (★ 4.9 (12)) for every product card on the storefront.
  const reviewSummariesByProduct = reviewSummaries(reviews);
  return <Store products={products} s={settings} canOrder={orderRequestsEnabled()} promos={promos.filter((promo) => promo.active)} reviewSummaries={reviewSummariesByProduct} />;
}
