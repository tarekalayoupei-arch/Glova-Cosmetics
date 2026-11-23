import { orderRequestsEnabled } from "@/lib/order-requests";
import { getProducts } from "@/lib/products";
import { getSettings } from "@/lib/settings";
import Store from "./Store";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [products, settings] = await Promise.all([getProducts(), getSettings()]);
  return <Store products={products} s={settings} canOrder={orderRequestsEnabled()} />;
}
