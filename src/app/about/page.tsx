import type { Metadata } from "next";
import { getSettings } from "@/lib/settings";
import StorefrontShell from "@/app/StorefrontShell";
import AboutContent from "./AboutContent";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "About Glova",
  description: "Discover Glova Cosmetics, an Emirati-owned distributor of authentic Korean beauty based in Dubai.",
};

export default async function AboutPage() {
  const settings = await getSettings();
  return <StorefrontShell s={settings}><AboutContent s={settings} /></StorefrontShell>;
}

