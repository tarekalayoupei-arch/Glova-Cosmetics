import type { Metadata } from "next";
import { getSettings } from "@/lib/settings";
import StorefrontShell from "@/app/StorefrontShell";
import PartnerContent from "./PartnerContent";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Partner With Us",
  description: "Contact Glova Cosmetics for authentic Korean beauty products, retail partnerships, and wholesale enquiries in the UAE.",
};

export default async function PartnerPage() {
  const settings = await getSettings();
  return <StorefrontShell s={settings}><PartnerContent s={settings} /></StorefrontShell>;
}
