/**
 * Official brand logos live in `public/images/brands/` and are served from
 * `/images/brands/<file>`. Logos are optional: any brand without a file falls
 * back to its text name in the UI, so adding a logo is just dropping the file in.
 */

/** Lower-case brand key (matches the existing catalogue filter logic). */
export function normalizeBrandKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Keyed by the normalised brand name, so "AXIS-Y", "axis y" and "AxisY" all
 * resolve to the same logo. Add a line here when a new brand joins the list.
 */
export const BRAND_LOGO_FILES: Record<string, string> = {
  "9wishes": "9wishes.png",
  abib: "abib.png",
  anua: "anua.png",
  aplb: "aplb.png",
  aprilskin: "aprilskin.png",
  arencia: "arencia.png",
  aromatica: "aromatica.png",
  axisy: "axisy.png",
  beautyofjoseon: "beautyofjoseon.png",
  betheskin: "betheskin.png",
  biodance: "biodance.png",
  // Spelled "BIOHEAL BOH" by the brand; the catalogue list uses "BOH Bio Heal".
  biohealboh: "biohealboh.png",
  bohbioheal: "biohealboh.png",
  bringgreen: "bringgreen.png",
  bywishtrend: "bywishtrend.png",
  celimax: "celimax.png",
  commonlabs: "commonlabs.png",
  cosnori: "cosnori.png",
  cosrx: "cosrx.png",
  dralthea: "dralthea.png",
  drceuracle: "drceuracle.png",
  drmelaxin: "drmelaxin.png",
  drrejuall: "drrejuall.png",
  elizavecca: "elizavecca.png",
  epii: "epii.png",
  eqqualberry: "eqqualberry.png",
  heimish: "heimish.png",
  jumiso: "jumiso.png",
  ksecret: "ksecret.png",
  marymay: "marymay.png",
  medicube: "medicube.png",
  missha: "missha.png",
  secretkey: "secretkey.png",
  skin1004: "skin1004.png",
  somebymi: "somebymi.png",
  tirtir: "tirtir.png",
  tocobo: "tocobo.png",
  vtcosmetics: "vtcosmetics.png",
};

/** Public URL for a brand logo, or undefined when none is mapped yet. */
export function brandLogoUrl(brand: string): string | undefined {
  const file = BRAND_LOGO_FILES[normalizeBrandKey(brand)];
  return file ? `/images/brands/${file}` : undefined;
}
