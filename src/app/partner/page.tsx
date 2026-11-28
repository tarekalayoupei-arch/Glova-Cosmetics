import type { Metadata } from "next";
import { getSettings } from "@/lib/settings";
import StorefrontShell from "@/app/StorefrontShell";
import PartnerContent from "./PartnerContent";

export const dynamic = "force-dynamic";

type PartnerSearchParams = Promise<{ type?: string | string[] }>;

function enquiryMode(type: string | string[] | undefined): "general" | "wholesale" {
  const requested = Array.isArray(type) ? type[0] : type;
  return requested === "general" ? "general" : "wholesale";
}

export async function generateMetadata({ searchParams }: { searchParams: PartnerSearchParams }): Promise<Metadata> {
  const mode = enquiryMode((await searchParams).type);
  return mode === "general"
    ? { title: "Contact Us", description: "Contact Glova Cosmetics for help with products, availability, and enquiries." }
    : { title: "Partner With Us", description: "Contact Glova Cosmetics about Korean beauty partnerships and wholesale enquiries in the UAE." };
}

export default async function PartnerPage({ searchParams }: { searchParams: PartnerSearchParams }) {
  const [settings, params] = await Promise.all([getSettings(), searchParams]);
  return <StorefrontShell s={settings}><PartnerContent s={settings} initialType={enquiryMode(params.type)} /></StorefrontShell>;
}
