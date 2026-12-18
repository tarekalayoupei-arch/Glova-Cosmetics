import type { Metadata } from "next";
import { getSettings } from "@/lib/settings";
import StorefrontShell from "@/app/StorefrontShell";
import PartnerContent from "./PartnerContent";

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

type PartnerSearchParams = Promise<{ type?: string | string[] }>;

function enquiryMode(type: string | string[] | undefined): "general" | "wholesale" {
  const requested = Array.isArray(type) ? type[0] : type;
  return requested === "general" ? "general" : "wholesale";
}

export async function generateMetadata({ searchParams }: { searchParams: PartnerSearchParams }): Promise<Metadata> {
  if ((await getSettings()).maintenanceMode === true) return { title: "Glova — Back soon" };
  const mode = enquiryMode((await searchParams).type);
  return mode === "general"
    ? { title: "Contact Us", description: "Contact Glova Cosmetics for help with products, availability, and enquiries." }
    : { title: "Partner With Us", description: "Contact Glova Cosmetics about Korean beauty partnerships and wholesale enquiries in the UAE." };
}

export default async function PartnerPage({ searchParams }: { searchParams: PartnerSearchParams }) {
  const [settings, params] = await Promise.all([getSettings(), searchParams]);
  if (settings.maintenanceMode === true) return <MaintenanceScreen message={settings.maintenanceMessage ?? ""} />;
  return <StorefrontShell s={settings}><PartnerContent s={settings} initialType={enquiryMode(params.type)} /></StorefrontShell>;
}
