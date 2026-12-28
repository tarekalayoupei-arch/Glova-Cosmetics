export const dynamic = "force-dynamic";

type LookupResult = {
  found: boolean;
  title: string;
  brand: string;
  imageUrl: string;
  source?: string;
  googleUrl: string;
};

const SERPER_TIMEOUT_MS = 3500;
const STEP_TIMEOUT_MS = 2800;

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const KNOWN_GENERAL_TRADING_BRANDS = [
  // Cosmetics, K-Beauty & Personal Care
  "BEAUTY OF JOSEON",
  "HARUHARU WONDER",
  "PYUNKANG YUL",
  "BY WISHTREND",
  "SOME BY MI",
  "SKIN1004",
  "MEDICUBE",
  "TOCOBO",
  "ROUND LAB",
  "TORRIDEN",
  "BIODANCE",
  "INNISFREE",
  "LANEIGE",
  "SULWHASOO",
  "DR.ALTHEA",
  "DR. ALTHEA",
  "DR.CEURACLE",
  "DR. CEURACLE",
  "DR.REJU-ALL",
  "DR.MELAXIN",
  "DR.JART+",
  "DR. JART+",
  "DR.G",
  "MARY&MAY",
  "MARY & MAY",
  "ROM&ND",
  "ROMAND",
  "ANUA",
  "COSRX",
  "TIRTIR",
  "MISSHA",
  "ABIB",
  "JUMISO",
  "CELIMAX",
  "AXIS-Y",
  "HEIMISH",
  "MIXSOON",
  "NUMBUZIN",
  "PURITO",
  "ISNTREE",
  "ETUDE",
  "CLIO",
  "PERIPERA",
  "BENTON",
  "KLAIRS",
  "EQQUALBERRY",
  "VT COSMETICS",
  "ARENCIA",
  "AROMATICA",
  "BRINGGREEN",
  "BRING GREEN",
  "BIOHEAL BOH",
  "ELIZAVECCA",
  "SECRET KEY",
  "K-SECRET",
  "KSECRET",
  "9WISHES",
  "APLB",
  "APRILSKIN",
  "COMMONLABS",
  "BE THE SKIN",
  "SKIN&LAB",
  "GOODAL",
  "BANILA CO",
  "MEDIHEAL",
  "ILLIYOON",
  "AESTURA",
  "CNP LABORATORY",
  "TONYMOLY",
  "HOLIKA HOLIKA",
  "NATURE REPUBLIC",
  "THE FACE SHOP",
  "D'ALBA",
  "DALBA",
  "L'OREAL",
  "L'ORÉAL",
  "GARNIER",
  "MAYBELLINE",
  "NIVEA",
  "EUCERIN",
  "CERAVE",
  "LA ROCHE-POSAY",
  "CETAPHIL",
  "NEUTROGENA",
  "THE ORDINARY",
  "PAULA'S CHOICE",
  "BIODERMA",
  "AVENE",
  "AVÈNE",
  "VICHY",
  "OLAPLEX",
  "KERASTASE",
  "KÉRASTASE",
  "SHEAMOISTURE",
  "DOVE",
  "VASELINE",
  "PANTENE",
  "HEAD & SHOULDERS",
  "GILLETTE",
  "ORAL-B",
  "COLGATE",
  "DETTOL",
  "UNILEVER",
  // Food, Beverages & Confectionery
  "FERRERO ROCHER",
  "FERRERO",
  "NUTELLA",
  "KINDER",
  "RED BULL",
  "MONSTER ENERGY",
  "COCA-COLA",
  "COCA COLA",
  "PEPSI",
  "NESCAFE",
  "NESCAFÉ",
  "NESTLE",
  "NESTLÉ",
  "LIPTON",
  "PRINGLES",
  "OREO",
  "CADBURY",
  "MARS",
  "SNICKERS",
  "TWIX",
  "BOUNTY",
  "MILKA",
  "LINDT",
  "TOBLERONE",
  "HARIBO",
  "LOACKER",
  "LOTUS BISCOFF",
  "ALMARAI",
  "LACNOR",
  "NADEC",
  "INDOMIE",
  "SAMYANG",
  "NONGSHIM",
  "OTTOGI",
  "LOTTE",
  "ORION",
  "BINGGRAE",
  "POKKA",
  "LAVAZZA",
  "ILLY",
  "DAVIDOFF",
  "HEINZ",
  "KELLOGG'S",
  "KELLOGGS",
  "QUAKER",
  // Sports Supplements & Nutrition
  "OPTIMUM NUTRITION",
  "MUSCLETECH",
  "DYMATIZE",
  "APPLIED NUTRITION",
  "MYPROTEIN",
  "CELLUCOR",
  "BIOTECHUSA",
  "SCITEC NUTRITION",
  "GRENADE",
  "BAREBELLS",
  "QUEST NUTRITION",
  "RULE 1",
  "BSN",
  "GHOST",
  "NOW FOODS",
  "NATURE'S BOUNTY",
  "SOLGAR",
  "CENTRUM",
  "CALIFORNIA GOLD NUTRITION",
];

function cleanCode(raw: string | null): string {
  if (!raw) return "";
  return raw.trim().replace(/^\s*GLV-/i, "").replace(/[\s-]+/g, "").trim();
}

function computeEan13CheckDigit(twelveDigits: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const digit = Number(twelveDigits[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const mod = sum % 10;
  return String(mod === 0 ? 0 : 10 - mod);
}

/**
 * Generates candidate lookup codes so EAN-13, UPC-A (12-digit), leading-zero EAN,
 * and ITF-14 outer carton codes all resolve cleanly.
 */
function buildLookupCodeCandidates(code: string): string[] {
  const candidates: string[] = [code];
  const pushUnique = (val: string) => {
    if (val && !candidates.includes(val)) candidates.push(val);
  };

  if (/^\d{14}$/.test(code)) {
    if (code.startsWith("0")) {
      pushUnique(code.slice(1));
    } else {
      const inner12 = code.slice(1, 13);
      pushUnique(`${inner12}${computeEan13CheckDigit(inner12)}`);
    }
  } else if (/^\d{12}$/.test(code)) {
    pushUnique(`0${code}`);
  } else if (/^0\d{12}$/.test(code)) {
    pushUnique(code.slice(1));
  }

  return candidates;
}

function buildGoogleUrl(code: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(code)}`;
}

/**
 * Akamai-protected storefronts that refuse BOTH server proxying and browser hotlinking (they answer
 * 403 / CORP same-site for every request). A product image from these hosts is useless in the WMS, so
 * skip it and take the next open CDN candidate (Amazon, Noon, Olive Young, YesStyle, iHerb, ...) instead.
 */
const BLOCKED_IMAGE_CDN_HOSTS = ["mafrservices.com", "carrefouruae.com"];

function isBlockedImageCdn(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return BLOCKED_IMAGE_CDN_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
  } catch {
    return false;
  }
}

function sanitizeImageUrl(url: unknown): string {
  if (typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return "";
  if (/\.(?:svg|ico)(?:$|\?)/i.test(trimmed)) return "";
  if (/(?:favicon|sprite|spacer|1x1|pixel\.gif|logo[-_.]?(?:header|footer|small|dark|light)?\.)/i.test(trimmed)) {
    return "";
  }
  // Skip blocked CDNs here so every picker (Serper images, thumbnails, shopping, organic, UPC) benefits.
  if (isBlockedImageCdn(trimmed)) return "";
  return trimmed;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#x27;|&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&ndash;|&#8211;/gi, "–")
    .replace(/&mdash;|&#8212;/gi, "—")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const num = Number(dec);
      return Number.isFinite(num) && num > 0 ? String.fromCodePoint(num) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const num = parseInt(hex, 16);
      return Number.isFinite(num) && num > 0 ? String.fromCodePoint(num) : "";
    })
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchJsonWithTimeout(
  url: string,
  headers: Record<string, string>,
  timeoutMs = STEP_TIMEOUT_MS,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: "GET",
      headers,
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function postJsonWithTimeout(
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
  timeoutMs = SERPER_TIMEOUT_MS,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...headers,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(
  url: string,
  headers: Record<string, string>,
  timeoutMs = STEP_TIMEOUT_MS,
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: "GET",
      headers,
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) return null;
    return await response.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractBrandFromTitle(cleanTitle: string): { brand: string; productTitle: string } {
  const bracketMatch = /^\[([^\]]{2,30})\]\s*(.+)$/.exec(cleanTitle);
  if (bracketMatch) {
    return {
      brand: bracketMatch[1].trim(),
      productTitle: bracketMatch[2].trim(),
    };
  }

  const upper = cleanTitle.toUpperCase();
  for (const known of KNOWN_GENERAL_TRADING_BRANDS) {
    const idx = upper.indexOf(known.toUpperCase());
    if (idx === 0) {
      const rest = cleanTitle.slice(known.length).replace(/^[\s·\-–—:|]+/, "").trim();
      return {
        brand: known,
        productTitle: rest || cleanTitle,
      };
    }
    if (idx > 0) {
      return {
        brand: known,
        productTitle: cleanTitle,
      };
    }
  }

  const dashSplit = /^([A-Za-z0-9.&'+ ]{2,24})\s+[-–—:]\s+(.{6,})$/.exec(cleanTitle);
  if (dashSplit && !/\d{5,}/.test(dashSplit[1])) {
    return {
      brand: dashSplit[1].trim(),
      productTitle: dashSplit[2].trim(),
    };
  }

  return { brand: "", productTitle: cleanTitle };
}

const MARKETPLACE_SUFFIX_PATTERN =
  /\s*(?:[|\-–—:•·]|\bat\b|\bon\b)\s*(?:Amazon(?:\.[a-z.]{2,6})?|Noon(?:\.com)?|Olive\s*Young(?:\s*Global)?|iHerb(?:\.com)?|Carrefour(?:\s*UAE)?|Namshi|Spinneys(?:\s*UAE)?|Lulu(?:\s*Hypermarket)?|Talabat(?:\s*Mart)?|Instashop|Life\s*Pharmacy|Aster(?:\s*Online|\s*Pharmacy)?|Boots(?:\s*UAE)?|Sephora(?:\s*UAE|\s*Middle\s*East)?|Faces(?:\.ae|\s*UAE)?|6thStreet|Mumzworld|FirstCry|Desertcart(?:\s*UAE)?|Ubuy(?:\s*UAE)?|Sharaf\s*DG|YesStyle|Stylevana|Jolse|StyleKorean|Soko\s*Glam|Lookfantastic|Cult\s*Beauty|Beauty\s*Bay|Nykaa|Watsons|Shopee|Lazada|Coupang|Gmarket|eBay|Walmart|Target|Costco|Kroger|Tesco|Sainsbury'?s|Open\s*Beauty\s*Facts|Open\s*Food\s*Facts|Open\s*Products\s*Facts|UPCitemdb|Barcode\s*Lookup|Barcode\s*Index|Barcode\s*Monster|Barcode\s*Spider|EAN-Search|EANdata|Go-UPC|Buycott|Incidecoder|Skinsort|CosDNA|Hwahae|MyFitnessPal|FatSecret| Fragrantica)(?:\b.*)?$/i;

function cleanSearchTitle(raw: string, codes: string[]): string {
  let text = decodeHtmlEntities(raw);
  for (const c of codes) {
    text = text.replace(new RegExp(`\\(?\\b${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b\\)?`, "gi"), " ");
  }

  text = text
    .replace(/^\s*(?:Buy|Shop|Order)\s+/i, "")
    .replace(/^\s*(?:EAN(?:-13)?|UPC(?:-A)?|ITF(?:-14)?|Barcode|GTIN(?:-13|-14)?|SKU)\s*[:#\-–—]?\s*/i, "")
    .replace(/\s+(?:Online\s+(?:at\s+Best\s+Price|in\s+(?:UAE|Dubai|KSA|Saudi\s+Arabia))|in\s+(?:UAE|Dubai)(?:\s+at\s+Best\s+Price)?).*$/i, "");

  // Run suffix strip twice in case of stacked suffixes like "Product - Olive Young | Amazon.ae"
  for (let pass = 0; pass < 2; pass += 1) {
    text = text.replace(MARKETPLACE_SUFFIX_PATTERN, "").trim();
  }

  // Strip trailing domain-only suffix like "| example.ae" or "- store.com"
  text = text
    .replace(/\s*[|\-–—:]\s*[A-Za-z0-9-]+\.(?:com|ae|co\.uk|org|net|kr|jp|de|fr|it|es|io|shop|store)\s*$/i, "")
    .replace(/\s*\.\.\.\s*$/, "")
    .replace(/^[\s|\-–—:,•·]+|[\s|\-–—:,•·]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (text.length > 140) {
    text = text.slice(0, 140).trim();
  }
  return text;
}

function isUsableProductCandidate(candidate: string): boolean {
  if (!candidate || candidate.length < 4) return false;
  if (
    /^(?:no results|duckduckgo|bing|google|barcode lookup|barcode search|ean search|upc lookup|upc database|search results|access denied|just a moment|verify you are human|page not found|404\b|amazon\.|noon\.com|olive young|iherb)/i.test(
      candidate,
    )
  ) {
    return false;
  }
  if (/^https?:\/\//i.test(candidate)) return false;
  if (/^\d+$/.test(candidate.replace(/\s+/g, ""))) return false;
  const alphaCount = (candidate.match(/[A-Za-z\u00C0-\u024F\u0600-\u06FF\uAC00-\uD7AF]/g) || []).length;
  return alphaCount >= 4;
}

type SerperSearchPayload = {
  knowledgeGraph?: {
    title?: unknown;
    imageUrl?: unknown;
    attributes?: Record<string, unknown>;
  };
  shopping?: {
    title?: unknown;
    source?: unknown;
    imageUrl?: unknown;
  }[];
  organic?: {
    title?: unknown;
    snippet?: unknown;
    link?: unknown;
    imageUrl?: unknown;
  }[];
};

type SerperImagesPayload = {
  images?: {
    title?: unknown;
    imageUrl?: unknown;
    thumbnailUrl?: unknown;
    imageWidth?: unknown;
    imageHeight?: unknown;
  }[];
};

function pickBestSerperImage(
  imagesPayload: SerperImagesPayload | null,
  searchPayload: SerperSearchPayload | null,
): string {
  const httpsDirect: string[] = [];
  const httpsThumbs: string[] = [];
  const httpFallback: string[] = [];

  const recordCandidate = (rawUrl: unknown, isThumb = false) => {
    const clean = sanitizeImageUrl(rawUrl);
    if (!clean) return;
    if (clean.startsWith("https://")) {
      if (isThumb) httpsThumbs.push(clean);
      else httpsDirect.push(clean);
    } else {
      httpFallback.push(clean);
    }
  };

  if (imagesPayload && Array.isArray(imagesPayload.images)) {
    for (const img of imagesPayload.images) {
      if (!img || typeof img !== "object") continue;
      const w = typeof img.imageWidth === "number" ? img.imageWidth : 200;
      const h = typeof img.imageHeight === "number" ? img.imageHeight : 200;
      if (w < 48 || h < 48) continue;
      recordCandidate(img.imageUrl, false);
      recordCandidate(img.thumbnailUrl, true);
    }
  }

  if (searchPayload?.knowledgeGraph) {
    recordCandidate(searchPayload.knowledgeGraph.imageUrl, false);
  }

  if (Array.isArray(searchPayload?.shopping)) {
    for (const item of searchPayload.shopping) {
      recordCandidate(item?.imageUrl, false);
    }
  }

  if (Array.isArray(searchPayload?.organic)) {
    for (const item of searchPayload.organic) {
      recordCandidate(item?.imageUrl, true);
    }
  }

  return httpsDirect[0] ?? httpsThumbs[0] ?? httpFallback[0] ?? "";
}

/**
 * Primary Global Barcode Lookup via Serper Google Search + Google Images API (`SERPER_API_KEY`).
 * Queries `/search` and `/images` in parallel (`gl: "ae"`, `3.5s` timeout).
 */
async function lookupSerperGoogle(
  apiKey: string,
  candidates: string[],
  originalCode: string,
): Promise<LookupResult | null> {
  const headers = { "X-API-KEY": apiKey };

  for (const queryCode of candidates.slice(0, 2)) {
    const [rawSearch, rawImages] = await Promise.all([
      postJsonWithTimeout(
        "https://google.serper.dev/search",
        headers,
        { q: queryCode, gl: "ae" },
        SERPER_TIMEOUT_MS,
      ),
      postJsonWithTimeout(
        "https://google.serper.dev/images",
        headers,
        { q: queryCode, gl: "ae" },
        SERPER_TIMEOUT_MS,
      ),
    ]);

    const searchPayload =
      rawSearch && typeof rawSearch === "object" ? (rawSearch as SerperSearchPayload) : null;
    const imagesPayload =
      rawImages && typeof rawImages === "object" ? (rawImages as SerperImagesPayload) : null;

    const titleCandidates: string[] = [];

    // 1. Organic Google Search results (primary clean product titles)
    if (Array.isArray(searchPayload?.organic)) {
      for (const item of searchPayload.organic.slice(0, 8)) {
        if (typeof item?.title !== "string") continue;
        const cleaned = cleanSearchTitle(item.title, candidates);
        if (isUsableProductCandidate(cleaned)) {
          titleCandidates.push(cleaned);
        }
      }
    }

    // 2. Knowledge Graph & Google Shopping titles if present
    if (typeof searchPayload?.knowledgeGraph?.title === "string") {
      const cleanedKg = cleanSearchTitle(searchPayload.knowledgeGraph.title, candidates);
      if (isUsableProductCandidate(cleanedKg)) {
        titleCandidates.unshift(cleanedKg);
      }
    }

    if (Array.isArray(searchPayload?.shopping)) {
      for (const shopItem of searchPayload.shopping.slice(0, 4)) {
        if (typeof shopItem?.title !== "string") continue;
        const cleanedShop = cleanSearchTitle(shopItem.title, candidates);
        if (isUsableProductCandidate(cleanedShop)) {
          titleCandidates.push(cleanedShop);
        }
      }
    }

    // 3. Google Images titles as backup if web organic had no clean title
    if (titleCandidates.length === 0 && Array.isArray(imagesPayload?.images)) {
      for (const imgItem of imagesPayload.images.slice(0, 5)) {
        if (typeof imgItem?.title !== "string") continue;
        const cleanedImgTitle = cleanSearchTitle(imgItem.title, candidates);
        if (isUsableProductCandidate(cleanedImgTitle)) {
          titleCandidates.push(cleanedImgTitle);
        }
      }
    }

    if (titleCandidates.length === 0) continue;

    // Prefer a candidate containing a recognized General Trading / K-Beauty brand when available
    const chosenCandidate =
      titleCandidates.find((cand) =>
        KNOWN_GENERAL_TRADING_BRANDS.some((b) => cand.toUpperCase().includes(b.toUpperCase())),
      ) ?? titleCandidates[0];

    let { brand, productTitle } = extractBrandFromTitle(chosenCandidate);
    const kgBrand = searchPayload?.knowledgeGraph?.attributes?.Brand;
    if (!brand && typeof kgBrand === "string" && kgBrand.trim()) {
      brand = kgBrand.trim();
    }

    const finalTitle = productTitle || chosenCandidate;
    if (!isUsableProductCandidate(finalTitle)) continue;

    let imageUrl = pickBestSerperImage(imagesPayload, searchPayload);

    // If barcode-only image search had 0 photos, fetch image by resolved product title
    if (!imageUrl) {
      const followUpImages = await postJsonWithTimeout(
        "https://google.serper.dev/images",
        headers,
        { q: `${brand ? `${brand} ` : ""}${finalTitle}`, gl: "ae" },
        2000,
      );
      if (followUpImages && typeof followUpImages === "object") {
        imageUrl = pickBestSerperImage(followUpImages as SerperImagesPayload, null);
      }
    }

    return {
      found: true,
      title: finalTitle,
      brand,
      imageUrl,
      source: "Google Search",
      googleUrl: buildGoogleUrl(originalCode),
    };
  }

  return null;
}

function parseOpenFactsPayload(payload: unknown, originalCode: string, source: string): LookupResult | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as {
    status?: number | string;
    product?: Record<string, unknown>;
  };
  if (record.status !== 1 && record.status !== "status_ok" && !record.product) return null;
  const product = record.product;
  if (!product || typeof product !== "object") return null;

  const rawBrand = typeof product.brands === "string" ? product.brands.split(",")[0].trim() : "";
  const quantity = typeof product.quantity === "string" ? product.quantity.trim() : "";
  const baseTitle = [
    product.product_name_en,
    product.product_name,
    product.product_name_ar,
    product.product_name_fr,
    product.product_name_ko,
    product.generic_name_en,
    product.generic_name,
  ]
    .find((candidate): candidate is string => typeof candidate === "string" && candidate.trim().length > 0)
    ?.trim() ?? "";

  const rawTitle =
    baseTitle && quantity && !baseTitle.toLowerCase().includes(quantity.toLowerCase())
      ? `${baseTitle} (${quantity})`
      : baseTitle;

  const imageUrl =
    sanitizeImageUrl(product.image_front_url) ||
    sanitizeImageUrl(product.image_url) ||
    sanitizeImageUrl(product.image_front_small_url) ||
    sanitizeImageUrl(product.image_thumb_url);

  if (!rawTitle && !rawBrand) return null;

  return {
    found: true,
    title: rawTitle || rawBrand,
    brand: rawBrand,
    imageUrl,
    source,
    googleUrl: buildGoogleUrl(originalCode),
  };
}

async function lookupOpenFactsRegistry(
  domain: string,
  sourceName: string,
  candidates: string[],
  originalCode: string,
): Promise<LookupResult | null> {
  for (const candidate of candidates) {
    const data = await fetchJsonWithTimeout(
      `https://${domain}/api/v2/product/${encodeURIComponent(candidate)}.json`,
      {
        Accept: "application/json",
        "User-Agent": "GlovaGeneralTradingWMS/2.0 (https://glova.ae)",
      },
      STEP_TIMEOUT_MS,
    );
    const parsed = parseOpenFactsPayload(data, originalCode, sourceName);
    if (parsed) return parsed;
  }
  return null;
}

async function lookupUpcItemDb(candidates: string[], originalCode: string): Promise<LookupResult | null> {
  for (const candidate of candidates) {
    const payload = await fetchJsonWithTimeout(
      `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(candidate)}`,
      {
        Accept: "application/json",
        "User-Agent": "GlovaGeneralTradingWMS/2.0",
      },
      STEP_TIMEOUT_MS,
    );
    if (!payload || typeof payload !== "object") continue;
    const items = (payload as { items?: unknown[] }).items;
    if (!Array.isArray(items) || items.length === 0) continue;
    const first = items[0];
    if (!first || typeof first !== "object") continue;

    const entry = first as {
      title?: unknown;
      brand?: unknown;
      images?: unknown;
    };

    const title = typeof entry.title === "string" ? entry.title.trim() : "";
    const brand = typeof entry.brand === "string" ? entry.brand.trim() : "";
    const images = Array.isArray(entry.images) ? entry.images.map(sanitizeImageUrl).filter(Boolean) : [];
    const imageUrl = images.find((url) => url.startsWith("https://")) ?? images[0] ?? "";

    if (!title && !brand) continue;

    return {
      found: true,
      title: title || brand,
      brand,
      imageUrl,
      source: "UPCitemdb",
      googleUrl: buildGoogleUrl(originalCode),
    };
  }
  return null;
}

async function fetchWebProductImage(query: string): Promise<string> {
  const html = await fetchTextWithTimeout(
    `https://www.bing.com/images/search?q=${encodeURIComponent(query)}&form=HDRSC2&first=1`,
    {
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "en-US,en;q=0.9",
      "User-Agent": BROWSER_USER_AGENT,
    },
    2400,
  );
  if (!html) return "";

  const turlMatch = /turl&quot;:&quot;(https:\/\/[^&"]+)&quot;/i.exec(html);
  if (turlMatch?.[1]) return decodeHtmlEntities(turlMatch[1]);

  const murlMatch = /murl&quot;:&quot;(https:\/\/[^&"]+\.(?:jpg|jpeg|png|webp))&quot;/i.exec(html);
  if (murlMatch?.[1]) return decodeHtmlEntities(murlMatch[1]);

  const thumbMatch = /<img[^>]+src="(https:\/\/tse\d+\.mm\.bing\.net\/th\?[^"]+)"/i.exec(html);
  if (thumbMatch?.[1]) return decodeHtmlEntities(thumbMatch[1]);

  return "";
}

async function lookupWebSearchFallback(candidates: string[], originalCode: string): Promise<LookupResult | null> {
  const headers = {
    Accept: "text/html,application/xhtml+xml",
    "Accept-Language": "en-US,en;q=0.9",
    "User-Agent": BROWSER_USER_AGENT,
  };

  const titleCandidates: string[] = [];
  let discoveredImage = "";

  const bingHtml = await fetchTextWithTimeout(
    `https://www.bing.com/search?q=${encodeURIComponent(`"${originalCode}"`)}`,
    headers,
    STEP_TIMEOUT_MS,
  );
  if (bingHtml && !/class="b_no"/i.test(bingHtml)) {
    const algoBlocks = bingHtml.split(/<li[^>]*class="[^"]*b_algo[^"]*"[^>]*>/i).slice(1, 9);
    for (const block of algoBlocks) {
      const hasCode = candidates.some((c) => block.includes(c));
      if (!hasCode && algoBlocks.length > 2) continue;
      const h2Match = /<h2[^>]*>\s*<a[^>]*>([\s\S]*?)<\/a>\s*<\/h2>/i.exec(block);
      if (h2Match) {
        const cleaned = cleanSearchTitle(decodeHtmlEntities(h2Match[1]), candidates);
        if (isUsableProductCandidate(cleaned)) titleCandidates.push(cleaned);
      }
      if (!discoveredImage) {
        const imgMatch = /<img[^>]+(?:src|data-src-hq)="(https:\/\/(?:th\.bing\.com|tse\d+\.mm\.bing\.net)\/[^"]+)"/i.exec(block);
        if (imgMatch?.[1]) discoveredImage = decodeHtmlEntities(imgMatch[1]);
      }
    }
  }

  if (titleCandidates.length === 0) {
    const ddgHtml = await fetchTextWithTimeout(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(originalCode)}`,
      headers,
      STEP_TIMEOUT_MS,
    );
    if (ddgHtml && !/No\s+results\s+found/i.test(ddgHtml)) {
      const blocks = ddgHtml.split(/class="result\s+results_links/i).slice(1, 10);
      for (const block of blocks) {
        if (!candidates.some((c) => block.includes(c))) continue;
        const aMatch = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
        if (aMatch) {
          const cleaned = cleanSearchTitle(decodeHtmlEntities(aMatch[1]), candidates);
          if (isUsableProductCandidate(cleaned)) titleCandidates.push(cleaned);
        }
        if (!discoveredImage) {
          const ddgImg = /<img[^>]+src="((?:https?:)?\/\/external-content\.duckduckgo\.com\/iu\/\?[^"]+)"/i.exec(block);
          if (ddgImg?.[1]) {
            const rawImg = decodeHtmlEntities(ddgImg[1]);
            discoveredImage = rawImg.startsWith("//") ? `https:${rawImg}` : rawImg;
          }
        }
      }
    }
  }

  if (titleCandidates.length === 0) return null;

  const bestCandidate =
    titleCandidates.find((cand) =>
      KNOWN_GENERAL_TRADING_BRANDS.some((b) => cand.toUpperCase().includes(b.toUpperCase())),
    ) ?? titleCandidates[0];

  const { brand, productTitle } = extractBrandFromTitle(bestCandidate);
  const finalTitle = productTitle || bestCandidate;
  if (!isUsableProductCandidate(finalTitle)) return null;

  if (!discoveredImage) {
    discoveredImage = await fetchWebProductImage(`${originalCode} ${brand ? `${brand} ` : ""}${finalTitle}`);
  }

  return {
    found: true,
    title: finalTitle,
    brand,
    imageUrl: discoveredImage,
    source: "Web Search",
    googleUrl: buildGoogleUrl(originalCode),
  };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = cleanCode(searchParams.get("code"));
  const fallbackGoogleUrl = buildGoogleUrl(code || "barcode");

  if (!code || code.length < 4 || code.length > 64 || !/^[A-Za-z0-9._-]+$/.test(code)) {
    return Response.json({
      found: false,
      title: "",
      brand: "",
      imageUrl: "",
      googleUrl: fallbackGoogleUrl,
    } satisfies LookupResult);
  }

  const candidates = buildLookupCodeCandidates(code);

  // 1) Primary Lookup: Serper Google Search & Google Images API (when SERPER_API_KEY is configured)
  const serperApiKey = process.env.SERPER_API_KEY?.trim();
  if (serperApiKey) {
    const serperMatch = await lookupSerperGoogle(serperApiKey, candidates, code);
    if (serperMatch) {
      return Response.json(serperMatch);
    }
  }

  // 2) Fallback: Open Beauty Facts
  const beautyMatch = await lookupOpenFactsRegistry("world.openbeautyfacts.org", "Open Beauty Facts", candidates, code);
  if (beautyMatch) {
    if (!beautyMatch.imageUrl) {
      beautyMatch.imageUrl = await fetchWebProductImage(`${code} ${beautyMatch.brand} ${beautyMatch.title}`);
    }
    return Response.json(beautyMatch);
  }

  // 3) Fallback: Open Food Facts
  const foodMatch = await lookupOpenFactsRegistry("world.openfoodfacts.org", "Open Food Facts", candidates, code);
  if (foodMatch) {
    if (!foodMatch.imageUrl) {
      foodMatch.imageUrl = await fetchWebProductImage(`${code} ${foodMatch.brand} ${foodMatch.title}`);
    }
    return Response.json(foodMatch);
  }

  // 4) Fallback: Open Products Facts
  const productsMatch = await lookupOpenFactsRegistry("world.openproductsfacts.org", "Open Products Facts", candidates, code);
  if (productsMatch) {
    if (!productsMatch.imageUrl) {
      productsMatch.imageUrl = await fetchWebProductImage(`${code} ${productsMatch.brand} ${productsMatch.title}`);
    }
    return Response.json(productsMatch);
  }

  // 5) Fallback: UPCitemdb Public Trial Registry
  const upcMatch = await lookupUpcItemDb(candidates, code);
  if (upcMatch) {
    if (!upcMatch.imageUrl) {
      upcMatch.imageUrl = await fetchWebProductImage(`${code} ${upcMatch.brand} ${upcMatch.title}`);
    }
    return Response.json(upcMatch);
  }

  // 6) Fallback: Direct Web Search HTML Snippet
  const webMatch = await lookupWebSearchFallback(candidates, code);
  if (webMatch) {
    return Response.json(webMatch);
  }

  return Response.json({
    found: false,
    title: "",
    brand: "",
    imageUrl: "",
    googleUrl: buildGoogleUrl(code),
  } satisfies LookupResult);
}
