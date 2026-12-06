import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { enquiries, orders, subscribers } from "@/db/schema";
import { getAllProducts } from "@/lib/products";
import { getSettings, type SiteSettings } from "@/lib/settings";
import { isAdmin, isAdminConfigured } from "@/lib/admin-auth";
import { login, logout, updateSettings, updatePolicies, saveProduct, deleteProduct, duplicateProduct, updateEnquiryStatus, deleteEnquiry } from "./actions";
import ImageInput from "./ImageInput";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Glova Admin", robots: { index: false, follow: false } };

const inp = "w-full border border-[#dfc1b5] rounded-lg px-3 py-2 text-sm bg-white";

/** The four footer policies, each with an English and an Arabic version. */
const POLICY_SECTIONS: { title: string; en: keyof SiteSettings; ar: keyof SiteSettings; hint: string }[] = [
  { title: "UAE Delivery & Shipping", en: "shippingPolicy", ar: "shippingPolicyAr", hint: "Shown when a visitor clicks “UAE Delivery & Shipping” in the footer." },
  { title: "Return Policy", en: "returnPolicy", ar: "returnPolicyAr", hint: "Shown when a visitor clicks “Return Policy” in the footer." },
  { title: "Privacy Policy", en: "privacyPolicy", ar: "privacyPolicyAr", hint: "Shown when a visitor clicks “Privacy Policy” in the footer." },
  { title: "Terms & Conditions", en: "termsPolicy", ar: "termsPolicyAr", hint: "Shown when a visitor clicks “Terms & Conditions” in the footer." },
];

type FieldType = "color" | "area" | "areaAr" | "image";
const groups: { title: string; fields: [keyof SiteSettings, string, FieldType?][] }[] = [
  {
    title: "Brand & Colors",
    fields: [
      ["brandName", "Company name"],
      ["logoUrl", "Logo image", "image"],
      ["currency", "Currency prefix (e.g. AED )"],
      ["primaryColor", "Primary rose-bronze color", "color"],
      ["darkColor", "Dark plum/espresso color", "color"],
      ["bgColor", "Page background color", "color"],
      ["cardColor", "Card surface tint", "color"],
      ["borderColor", "Divider / border color", "color"],
      ["announcement", "Top metallic ribbon text"],
    ],
  },
  {
    title: "Hero Section",
    fields: [
      ["heroImage", "Hero image 1", "image"],
      ["heroImage2", "Hero image 2 (optional)", "image"],
      ["heroImage3", "Hero image 3 (optional)", "image"],
      ["heroImage4", "Hero image 4 (optional)", "image"],
      ["heroImage5", "Hero image 5 (optional)", "image"],
      ["heroImage6", "Hero image 6 (optional)", "image"],
      ["heroImage7", "Hero image 7 (optional)", "image"],
      ["heroImage8", "Hero image 8 (optional)", "image"],
      ["heroEyebrow", "Small text above the headline (hidden over the hero — kept for the About section)"],
      ["heroEyebrowAr", "Small text above the headline (Arabic — also hidden over the hero)"],
      ["heroTitle", "Headline on the image (English)"],
      ["heroTitleAr", "Headline on the image (Arabic)"],
      ["heroSubtitle", "Company description (English) — now shown in the About section, not over the hero", "area"],
      ["heroSubtitleAr", "Company description (Arabic) — shown in About, not over the hero", "area"],
      ["heroButton", "Primary button text (English)"],
      ["heroButtonAr", "Primary button text (Arabic)"],
      ["heroSecondaryButton", "Secondary button text (English)"],
      ["heroSecondaryButtonAr", "Secondary button text (Arabic)"],
      ["shopTitle", "Catalog section title"],
    ],
  },
  {
    title: "About Glova & Stats",
    fields: [
      ["aboutTitle", "About section title"],
      ["stat1Num", "Stat 1 number"],
      ["stat1Label", "Stat 1 label"],
      ["stat2Num", "Stat 2 number"],
      ["stat2Label", "Stat 2 label"],
      ["stat3Num", "Stat 3 number"],
      ["stat3Label", "Stat 3 label"],
      ["stat4Num", "Stat 4 number"],
      ["stat4Label", "Stat 4 label"],
      ["aboutText", "About description", "area"],
    ],
  },
  {
    title: "4 Key Highlights",
    fields: [
      ["feature1Icon", "Card 1 icon (no longer shown — site uses fixed bronze line icons)"],
      ["feature1Title", "Card 1 title"],
      ["feature1Text", "Card 1 text"],
      ["feature2Icon", "Card 2 icon (no longer shown — site uses fixed bronze line icons)"],
      ["feature2Title", "Card 2 title"],
      ["feature2Text", "Card 2 text"],
      ["feature3Icon", "Card 3 icon (no longer shown — site uses fixed bronze line icons)"],
      ["feature3Title", "Card 3 title"],
      ["feature3Text", "Card 3 text"],
      ["feature4Icon", "Card 4 icon (no longer shown — site uses fixed bronze line icons)"],
      ["feature4Title", "Card 4 title"],
      ["feature4Text", "Card 4 text"],
    ],
  },
  {
    title: "Brands We Carry",
    fields: [
      ["brandsTitle", "Brands section title"],
      ["brandsList", "Comma-separated brand names", "area"],
    ],
  },
  {
    title: "Marketplaces, Partner & Contact",
    fields: [
      ["findUsTitle", "Where to Find Us title"],
      ["amazonUrl", "Amazon.ae store URL"],
      ["carrefourUrl", "Carrefour UAE URL"],
      ["partnerTitle", "Partner section title"],
      ["partnerText", "Partner text", "area"],
      ["contactName", "Contact person"],
      ["contactEmail", "Contact email"],
      ["contactPhone", "Phone (as displayed)"],
      ["contactAddress", "Dubai office address (English)"],
      ["contactAddressAr", "Dubai office address (Arabic)"],
      ["whatsapp", "WhatsApp number — digits only, with country code (e.g. 971569032939)"],
      ["instagram", "Instagram URL (icon shows in footer when set)"],
      ["tiktok", "TikTok URL (icon shows in footer when set)"],
      ["newsletterTitle", "Newsletter title (English)"],
      ["newsletterTitleAr", "Newsletter title (Arabic)"],
      ["newsletterText", "Newsletter subtitle (English)", "area"],
      ["newsletterTextAr", "Newsletter subtitle (Arabic)", "area"],
    ],
  },
  {
    title: "Footer",
    fields: [
      ["footerTagline", "Brand tagline (English)"],
      ["footerTaglineAr", "Brand tagline (Arabic)"],
      ["footerText", "Copyright line"],
    ],
  },
];

export default async function Admin({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; saved?: string; edit?: string; login?: string }>;
}) {
  const params = await searchParams;
  const configured = isAdminConfigured();
  if (!(await isAdmin())) {
    return (
      <main className="min-h-screen grid place-items-center bg-[#fdf0eb] px-5">
        <section className="w-full max-w-sm space-y-4 rounded-2xl border border-[#dfc1b5] bg-white p-8 shadow-sm">
          <img src="/images/glova-logo.png" alt="Glova Cosmetics" className="h-14 mx-auto object-contain" />
          <h1 className="text-3xl font-serif italic text-[#2e1520] text-center">Admin Login</h1>
          {configured ? (
            <form action={login} className="space-y-4">
              <label className="block space-y-2 text-sm">
                <span>Password</span>
                <input name="password" type="password" autoComplete="current-password" className={inp} required maxLength={1024} />
              </label>
              {params.login === "invalid" && <p role="alert" className="text-sm text-rose-800">Incorrect password.</p>}
              <button className="w-full bg-[#2e1520] text-white rounded-lg py-2.5 text-sm">Sign in</button>
            </form>
          ) : <p className="text-center text-sm">Admin sign-in is not configured on this deployment.</p>}
          <p className="text-center text-xs"><a href="/" className="text-[#9a5d52] underline underline-offset-4">Back to the website</a></p>
        </section>
      </main>
    );
  }
  const { tab = "settings", saved, edit } = params;
  const s = await getSettings();
  const tabs = ["settings", "policies", "products", "enquiries", "orders", "subscribers"];

  return (
    <div className="min-h-screen bg-[#fdf0eb] text-[#2e1520]">
      <header className="bg-[#2e1520] text-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <span className="font-medium tracking-wide">{s.brandName} · Admin</span>
          <div className="flex gap-4 items-center text-sm">
            <a href="/" target="_blank" rel="noreferrer" className="underline text-[#dfc1b5]">View site ↗</a>
            <form action={logout}><button className="hover:text-[#dfc1b5]">Logout</button></form>
          </div>
        </div>
        <nav className="max-w-6xl mx-auto px-6 flex gap-1">
          {tabs.map((t) => (
            <a
              key={t}
              href={`/admin?tab=${t}`}
              className={`px-4 py-2 capitalize text-sm rounded-t-lg ${
                tab === t ? "bg-[#fdf0eb] text-[#2e1520] font-medium" : "text-[#dfc1b5]"
              }`}
            >
              {t}
            </a>
          ))}
        </nav>
      </header>
      <main className="max-w-6xl mx-auto p-6">
        {saved && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl p-3 mb-4 text-sm">
            Saved successfully ✓
          </div>
        )}
        <Summary />

        {tab === "settings" && (
          <form action={updateSettings} className="space-y-6">
            <input type="hidden" name="enableOrderingPresent" value="1" />
            <input type="hidden" name="enableCardPaymentPresent" value="1" />
            <section className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-6 shadow-sm">
              <h2 className="mb-4 font-serif text-2xl italic text-[#9a5d52]">Store switches</h2>
              <div className="space-y-4">
                <label className="flex items-center gap-3 text-sm">
                  <input type="checkbox" name="enableOrdering" defaultChecked={s.enableOrdering === "true"} className="h-4 w-4 shrink-0 accent-[#2e1520]" />
                  <span dir="ltr">
                    <span className="font-medium">Enable Ordering, Prices &amp; Shopping Bag</span>
                    <span className="block text-xs text-[#9a5d52]" dir="rtl" lang="ar">تفعيل الأسعار وسلة المشتريات والطلبات</span>
                  </span>
                </label>
                <label className="flex items-center gap-3 text-sm">
                  <input type="checkbox" name="enableCardPayment" defaultChecked={s.enableCardPayment !== "false"} className="h-4 w-4 shrink-0 accent-[#2e1520]" />
                  <span dir="ltr">
                    <span className="font-medium">Show Card Payment Option (Stripe / Apple Pay)</span>
                    <span className="block text-xs text-[#9a5d52]" dir="rtl" lang="ar">إظهار خيار الدفع بالبطاقة (Stripe / Apple Pay)</span>
                  </span>
                </label>
                <p className="text-xs text-[#4a2535]/70">Shows Card / Apple Pay in checkout. Add STRIPE_SECRET_KEY in Vercel Environment Variables when ready to accept live card payments.</p>
              </div>
            </section>
            {groups.map((g) => (
              <section key={g.title} className="bg-white rounded-2xl p-6 border border-[#dfc1b5]/60 shadow-sm">
                <h2 className="font-serif italic text-2xl text-[#9a5d52] mb-4">{g.title}</h2>
                <div className="grid md:grid-cols-3 gap-4">
                  {g.fields.map(([k, label, type]) => (
                    <label key={k} className={`text-sm space-y-1 ${type === "area" || type === "areaAr" ? "md:col-span-3" : ""}`}>
                      <span className="text-[#4a2535] text-xs uppercase tracking-wider">{label}</span>
                      {type === "area" ? (
                        <textarea name={k} defaultValue={s[k]} rows={4} className={inp} />
                      ) : type === "areaAr" ? (
                        <textarea name={k} defaultValue={s[k]} rows={4} dir="rtl" lang="ar" className={`${inp} text-end`} />
                      ) : type === "color" ? (
                        <div className="flex gap-2 items-center">
                          <input type="color" name={k} defaultValue={s[k]} className="w-12 h-10 rounded border border-[#dfc1b5]" />
                          <span className="text-xs text-[#9a5d52] font-mono">{s[k]}</span>
                        </div>
                      ) : type === "image" ? (
                        <ImageInput name={k} defaultValue={s[k]} />
                      ) : (
                        <input name={k} defaultValue={s[k]} className={inp} />
                      )}
                    </label>
                  ))}
                </div>
              </section>
            ))}
            <button className="bg-[#2e1520] hover:bg-[#4a2535] text-white rounded-full px-8 py-3 text-sm shadow-lg sticky bottom-4">
              Save all changes
            </button>
          </form>
        )}

        {tab === "policies" && <Policies s={s} />}
        {tab === "products" && <Products editId={edit ? Number(edit) : undefined} currency={s.currency} />}
        {tab === "enquiries" && <Enquiries />}
        {tab === "orders" && <Orders currency={s.currency} />}
        {tab === "subscribers" && <Subs />}
      </main>
    </div>
  );
}

async function Products({ editId, currency }: { editId?: number; currency: string }) {
  const list = await getAllProducts();
  const p = list.find((x) => x.id === editId);
  return (
    <div className="grid lg:grid-cols-3 gap-6">
      <form action={saveProduct} key={p?.id ?? "new"} className="bg-white rounded-2xl p-6 border border-[#dfc1b5]/60 shadow-sm space-y-3 h-fit">
        <h2 className="font-serif italic text-2xl text-[#9a5d52]">{p ? "Edit product" : "Add product"}</h2>
        <input type="hidden" name="id" defaultValue={p?.id ?? ""} />
        <input name="brand" placeholder="Brand (e.g. ANUA, MEDICUBE, TOCOBO)" defaultValue={p?.brand} className={inp} required />
        <input name="name" placeholder="Product name" defaultValue={p?.name} className={inp} required />
        <input name="nameAr" placeholder="Product name (Arabic) — optional" defaultValue={p?.nameAr ?? ""} dir="rtl" lang="ar" className={`${inp} text-end`} />
        <input name="size" placeholder="Type & size (e.g. Serum · 30 ml)" defaultValue={p?.size} className={inp} />
        <input name="category" placeholder="Category (e.g. Serums & Ampoules)" defaultValue={p?.category} className={inp} required />
        <textarea name="description" placeholder="Description" defaultValue={p?.description} rows={3} className={inp} required />
        <textarea name="descriptionAr" placeholder="Description (Arabic) — optional, leave blank to translate automatically" defaultValue={p?.descriptionAr ?? ""} rows={2} dir="rtl" lang="ar" className={`${inp} text-end`} />
        <div className="flex gap-2">
          <input name="price" type="number" step="0.01" placeholder="Price" defaultValue={p ? p.price / 100 : ""} className={inp} required />
          <input name="rating" type="number" step="0.1" min="0" max="5" placeholder="Rating" defaultValue={p?.rating ?? 4.8} className={inp} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 text-xs"><span>Stock (blank = available)</span><input name="stock" type="number" min="0" step="1" placeholder="Blank = available" defaultValue={p?.stock ?? ""} className={inp} /></label>
          <label className="space-y-1 text-xs"><span>Sort order</span><input name="sortOrder" type="number" step="1" defaultValue={p?.sortOrder ?? 0} className={inp} /></label>
        </div>
        <input name="badge" placeholder="Badge (e.g. Bestseller, New)" defaultValue={p?.badge} className={inp} />
        <div className="flex flex-wrap gap-4 rounded-lg bg-[#fdf0eb] p-3 text-xs">
          <label className="flex items-center gap-2"><input type="checkbox" name="visible" defaultChecked={p?.visible ?? true} /> Visible on website</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="featured" defaultChecked={p?.featured ?? false} /> Featured product</label>
        </div>
        <ImageInput name="image" label="Product photo URL" defaultValue={p?.image ?? ""} placeholder="Image URL or upload" required />
        <ImageInput name="lifestyleImage" label="Lifestyle photo (woman using the product)" defaultValue={p?.lifestyleImage ?? ""} placeholder="Lifestyle photo URL or upload (optional)" />
        <div className="flex gap-2 pt-2">
          <button className="flex-1 bg-[#2e1520] text-white rounded-full py-2.5 text-sm">{p ? "Update product" : "Add product"}</button>
          {p && <a href="/admin?tab=products" className="px-4 py-2 border border-[#dfc1b5] rounded-full text-sm">Cancel</a>}
        </div>
      </form>
      <div className="lg:col-span-2 bg-white rounded-2xl border border-[#dfc1b5]/60 shadow-sm divide-y divide-[#f4e2db]">
        {list.map((x) => (
          <div key={x.id} className="flex items-center gap-4 p-4">
            <img src={x.image} alt="" className="w-14 h-14 rounded-lg object-contain bg-[#fdf0eb] p-1" />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] uppercase tracking-widest text-[#9a5d52]">{x.brand}</p>
              <p className="font-medium text-sm truncate">{x.name}</p>
              <p className="text-xs text-[#4a2535]/70">
                {x.category} {x.size ? `· ${x.size}` : ""} · {currency}{(x.price / 100).toFixed(2)}
              </p>
              <p className="text-[11px] text-[#9a5d52]">{x.visible ? "Visible" : "Hidden"}{x.featured ? " · Featured" : ""}{x.stock !== null ? ` · Stock: ${x.stock}` : ""}{x.badge ? ` · ${x.badge}` : ""}{x.nameAr ? " · Arabic name" : ""}</p>
            </div>
            <a href={`/admin?tab=products&edit=${x.id}`} className="text-sm underline text-[#9a5d52]">Edit</a>
            <form action={duplicateProduct}><input type="hidden" name="id" value={x.id} /><button className="text-sm text-[#4a2535] hover:underline">Duplicate</button></form>
            <form action={deleteProduct}>
              <input type="hidden" name="id" value={x.id} />
              <button className="text-sm text-rose-700 hover:underline">Delete</button>
            </form>
          </div>
        ))}
      </div>
    </div>
  );
}

async function Orders({ currency }: { currency: string }) {
  const list = await db.select().from(orders).orderBy(desc(orders.createdAt));
  return (
    <div className="bg-white rounded-2xl border border-[#dfc1b5]/60 shadow-sm overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-[#f4e2db] text-left text-[#2e1520]">
          <tr>{["#", "Date", "Customer", "Address", "Items", "Total"].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody>
          {list.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-[#9a5d52]">No orders yet</td></tr>}
          {list.map((o) => (
            <tr key={o.id} className="border-t border-[#f4e2db]">
              <td className="p-3">{o.id}</td>
              <td className="p-3">{o.createdAt.toLocaleString()}</td>
              <td className="p-3">{o.name}<br /><span className="text-[#9a5d52] text-xs">{o.email}</span></td>
              <td className="p-3">{o.address}</td>
              <td className="p-3">{(JSON.parse(o.items) as { qty: number }[]).reduce((a, i) => a + i.qty, 0)} items</td>
              <td className="p-3 font-medium">{currency}{(o.total / 100).toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function Subs() {
  const list = await db.select().from(subscribers).orderBy(desc(subscribers.createdAt));
  return (
    <div className="bg-white rounded-2xl border border-[#dfc1b5]/60 shadow-sm divide-y divide-[#f4e2db]">
      {list.length === 0 && <p className="p-6 text-center text-[#9a5d52]">No subscribers yet</p>}
      {list.map((x) => (
        <div key={x.id} className="p-3 text-sm flex justify-between">
          <span>{x.email}</span>
          <span className="text-[#9a5d52]">{x.createdAt.toLocaleDateString()}</span>
        </div>
      ))}
    </div>
  );
}


async function Summary() {
  const [productList, enquiryList, orderList, subscriberList] = await Promise.all([
    getAllProducts(),
    db.select({ id: enquiries.id, status: enquiries.status }).from(enquiries),
    db.select({ id: orders.id }).from(orders),
    db.select({ id: subscribers.id }).from(subscribers),
  ]);
  const cards = [
    ["Products", String(productList.length), `${productList.filter((p) => p.visible).length} visible`],
    ["New enquiries", String(enquiryList.filter((e) => e.status === "new").length), `${enquiryList.length} total`],
    ["Orders", String(orderList.length), "Saved requests"],
    ["Subscribers", String(subscriberList.length), "Newsletter list"],
  ];
  return (
    <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map(([label, value, note]) => (
        <div key={label} className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-4 shadow-sm">
          <p className="text-[11px] uppercase tracking-wider text-[#9a5d52]">{label}</p>
          <p className="mt-1 font-serif text-3xl italic text-[#2e1520]">{value}</p>
          <p className="text-xs text-[#4a2535]/70">{note}</p>
        </div>
      ))}
    </div>
  );
}

async function Enquiries() {
  const list = await db.select().from(enquiries).orderBy(desc(enquiries.createdAt));
  return (
    <div className="space-y-4">
      {list.length === 0 && <div className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-8 text-center text-sm text-[#9a5d52]">No enquiries yet.</div>}
      {list.map((e) => (
        <article key={e.id} className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-[#9a5d52]">#{e.id} · {e.type} · {e.createdAt.toLocaleString()}</p>
              <h2 className="mt-1 font-medium">{e.subject}</h2>
              <p className="text-sm text-[#4a2535]">{e.name} · <a className="underline" href={`mailto:${e.email}`}>{e.email}</a>{e.phone ? ` · ${e.phone}` : ""}</p>
            </div>
            <span className="rounded-full bg-[#f4e2db] px-3 py-1 text-xs capitalize">{e.status}</span>
          </div>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#4a2535]">{e.message}</p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <form action={updateEnquiryStatus} className="flex items-center gap-2">
              <input type="hidden" name="id" value={e.id} />
              <label className="text-xs">Status
                <select name="status" defaultValue={e.status} className="ml-2 rounded-lg border border-[#dfc1b5] px-2 py-2 text-xs">
                  <option value="new">New</option>
                  <option value="contacted">Contacted</option>
                  <option value="closed">Closed</option>
                </select>
              </label>
              <button className="rounded-full bg-[#2e1520] px-4 py-2 text-xs text-white">Update</button>
            </form>
            <form action={deleteEnquiry}><input type="hidden" name="id" value={e.id} /><button className="text-xs text-rose-700 hover:underline">Delete</button></form>
          </div>
        </article>
      ))}
    </div>
  );
}

/**
 * Dedicated Policies tab. Saves through its own action so editing policies can
 * never overwrite the other (80+) site settings.
 */
async function Policies({ s }: { s: SiteSettings }) {
  return (
    <form action={updatePolicies} className="space-y-6">
      <p className="rounded-xl border border-[#dfc1b5]/60 bg-white p-4 text-sm text-[#4a2535]">
        Edit the four footer policies below. Each one appears instantly in the footer pop-up for its language —
        leave the Arabic box empty to show the English text to Arabic visitors.
      </p>

      {POLICY_SECTIONS.map((section, index) => (
        <section key={section.title} className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-start justify-between gap-4 border-b border-[#f4e2db] pb-3">
            <div>
              <h2 className="font-serif text-2xl italic text-[#9a5d52]">{index + 1}. {section.title}</h2>
              <p className="mt-1 text-xs text-[#4a2535]/70">{section.hint}</p>
            </div>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium uppercase tracking-wider text-[#2e1520]">English</span>
              <textarea name={section.en} defaultValue={s[section.en]} rows={4} className={inp} aria-label={`${section.title} — English`} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium uppercase tracking-wider text-[#2e1520]">العربية</span>
              <textarea name={section.ar} defaultValue={s[section.ar]} rows={4} dir="rtl" lang="ar" className={`${inp} text-end`} aria-label={`${section.title} — العربية`} />
            </label>
          </div>
        </section>
      ))}

      <button className="rounded-full bg-[#2e1520] px-8 py-3 text-sm text-white shadow-lg transition hover:bg-[#4a2535]">
        Save policies
      </button>
    </form>
  );
}
