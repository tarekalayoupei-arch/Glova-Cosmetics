export type BrandItem = { name: string; logo: string; active: boolean };

/** Built-in logo files. Keys are brand names in lower case without punctuation. */
const BRAND_LOGOS: Record<string, string> = {
  "9wishes": "9wishes.png", abib: "abib.png", anua: "anua.png", aplb: "aplb.png", aprilskin: "aprilskin.png", arencia: "arencia.png",
  aromatica: "aromatica.png", axisy: "axisy.png", beautyofjoseon: "beautyofjoseon.png", betheskin: "betheskin.png", biodance: "biodance.png",
  biohealboh: "biohealboh.png", bringgreen: "bringgreen.png", bywishtrend: "bywishtrend.png", celimax: "celimax.png", commonlabs: "commonlabs.png",
  cosnori: "cosnori.png", cosrx: "cosrx.png", dralthea: "dralthea.png", drceuracle: "drceuracle.png", drmelaxin: "drmelaxin.png", drrejuall: "drrejuall.png",
  elizavecca: "elizavecca.png", epii: "epii.png", eqqualberry: "eqqualberry.png", heimish: "heimish.png", jumiso: "jumiso.png", ksecret: "ksecret.png",
  marymay: "marymay.png", medicube: "medicube.png", missha: "missha.png", secretkey: "secretkey.png", skin1004: "skin1004.png", somebymi: "somebymi.png",
  tirtir: "tirtir.png", tocobo: "tocobo.png", vtcosmetics: "vtcosmetics.png",
};

const normalizeBrand = (value: string) => {
  const key = value.toLowerCase().replace(/[^a-z0-9]/g, "");
  return key === "bohbioheal" ? "biohealboh" : key;
};

/** The logo file that ships with the site for a brand, or an empty string when there is none. */
export function defaultBrandLogo(name: string): string {
  const filename = BRAND_LOGOS[normalizeBrand(name)];
  return filename ? `/images/brands/${filename}` : "";
}

/** Reads the Brands Manager setting. Returns null when it was never saved or cannot be read. */
export function parseBrandsConfig(raw: string | null | undefined): BrandItem[] | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed
      .filter((item) => !!item && typeof item.name === "string" && item.name.trim())
      .map((item) => ({ name: String(item.name).trim(), logo: typeof item.logo === "string" ? item.logo : "", active: item.active !== false }));
  } catch {
    return null;
  }
}

/** Brands to show in the shop, in the saved order. Falls back to the old comma-separated list with the built-in logos. */
export function brandsFor(settings: { brandsConfig?: string; brandsList: string }): BrandItem[] {
  const saved = parseBrandsConfig(settings.brandsConfig);
  const items = saved ?? settings.brandsList.split(",").map((name) => name.trim()).filter(Boolean).map((name) => ({ name, logo: "", active: true }));
  return items.filter((item) => item.active !== false);
}
