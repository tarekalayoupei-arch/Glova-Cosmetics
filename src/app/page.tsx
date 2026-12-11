import { orderRequestsEnabled } from "@/lib/order-requests";
import { getPromos } from "@/lib/operations";
import { getProducts } from "@/lib/products";
import { getSettings } from "@/lib/settings";
import Store from "./Store";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [products, settings, promos] = await Promise.all([getProducts(), getSettings(), getPromos()]);
  return <Store products={products} s={settings} canOrder={orderRequestsEnabled()} promos={promos.filter((promo) => promo.active)} />;
}
