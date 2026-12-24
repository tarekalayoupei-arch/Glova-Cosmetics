export const dynamic = "force-dynamic";

type LookupResult = {
  found: boolean;
  title: string;
  brand: string;
  imageUrl: string;
  source?: string;
  googleUrl: string;
};

const STEP_TIMEOUT_MS = 2800;

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const KNOWN_GENERAL_TRADING_BRANDS = [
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
  // Consumer Goods, Personal Care & Cosmetics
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
  "DOVE",
  "VASSELINE",
  "VASELINE",
  "PANTENE",
  "HEAD & SHOULDERS",
  "GILLETTE",
  "ORAL-B",
  "COLGATE",
  "DETTOL",
  "UNILEVER",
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

function sanitizeImageUrl(url: unknown): string {
  if (typeof url !== "string") return "";
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : "";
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

async function fetchJsonWithTimeout(url: string, headers: Record<string, string>, timeoutMs = STEP_TIMEOUT_MS): Promise<unknown> {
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

async function fetchTextWithTimeout(url: string, headers: Record<string, string>, timeoutMs = STEP_TIMEOUT_MS): Promise<string | null> {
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

function cleanSearchTitle(raw: string, codes: string[]): string {
  let text = raw;
  for (const c of codes) {
    text = text.replace(new RegExp(`\\(?\\b${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b\\)?`, "gi"), " ");
  }
  text = text
    .replace(/^\s*(?:EAN(?:-13)?|UPC(?:-A)?|ITF(?:-14)?|Barcode|GTIN|SKU)\s*[:#-]?\s*/i, "")
    .replace(
      /\s*[|\-–—:]\s*(?:Amazon(?:\.[a-z.]+)?|eBay|Walmart|Target|Carrefour(?:\s*UAE)?|Noon|Namshi|Spinneys|Lulu(?:\s*Hypermarket)?|Talabat|Instashop|iHerb|Olive\s*Young|YesStyle|Stylevana|Jolse|StyleKorean|Sephora|Watsons|Boots|Shopee|Lazada|Coupang|Barcode\s*Lookup|Barcode\s*Index|UPCitemdb|EAN-Search|Open\s*Food\s*Facts|Open\s*Beauty\s*Facts|Open\s*Products\s*Facts|Go-UPC|Buycott|Incidecoder|Skinsort|MyFitnessPal|FatSecret).*$/i,
      "",
    )
    .replace(/\s*\.\.\.\s*$/, "")
    .replace(/^[\s|\-–—:,]+|[\s|\-–—:,]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (text.length > 140) {
    text = text.slice(0, 140).trim();
  }
  return text;
}

function isUsableProductCandidate(candidate: string): boolean {
  if (!candidate || candidate.length < 5) return false;
  if (
    /^(?:no results|duckduckgo|bing|barcode lookup|ean search|upc lookup|search results|access denied|just a moment|verify you are human)/i.test(
      candidate,
    )
  ) {
    return false;
  }
  if (/^https?:\/\//i.test(candidate)) return false;
  const alphaCount = (candidate.match(/[A-Za-z\u00C0-\u024F\u0600-\u06FF\uAC00-\uD7AF]/g) || []).length;
  return alphaCount >= 4;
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

  // Prefer Bing's clean HTTPS cached thumbnail (turl) or direct HTTPS product image (murl)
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

  // 5a) Query Bing Web Search for "{code}" across all product categories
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

  // 5b) Query DuckDuckGo HTML Search if Bing returned no usable title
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

  // 1) Open Food Facts (Food, Beverages, Snacks & Sports Supplements)
  const foodMatch = await lookupOpenFactsRegistry("world.openfoodfacts.org", "Open Food Facts", candidates, code);
  if (foodMatch) {
    if (!foodMatch.imageUrl) {
      foodMatch.imageUrl = await fetchWebProductImage(`${code} ${foodMatch.brand} ${foodMatch.title}`);
    }
    return Response.json(foodMatch);
  }

  // 2) Open Beauty Facts (Cosmetics, Skincare & Personal Care)
  const beautyMatch = await lookupOpenFactsRegistry("world.openbeautyfacts.org", "Open Beauty Facts", candidates, code);
  if (beautyMatch) {
    if (!beautyMatch.imageUrl) {
      beautyMatch.imageUrl = await fetchWebProductImage(`${code} ${beautyMatch.brand} ${beautyMatch.title}`);
    }
    return Response.json(beautyMatch);
  }

  // 3) Open Products Facts (General Consumer Goods, Household & Electronics)
  const productsMatch = await lookupOpenFactsRegistry("world.openproductsfacts.org", "Open Products Facts", candidates, code);
  if (productsMatch) {
    if (!productsMatch.imageUrl) {
      productsMatch.imageUrl = await fetchWebProductImage(`${code} ${productsMatch.brand} ${productsMatch.title}`);
    }
    return Response.json(productsMatch);
  }

  // 4) UPCitemdb Public Trial Registry
  const upcMatch = await lookupUpcItemDb(candidates, code);
  if (upcMatch) {
    if (!upcMatch.imageUrl) {
      upcMatch.imageUrl = await fetchWebProductImage(`${code} ${upcMatch.brand} ${upcMatch.title}`);
    }
    return Response.json(upcMatch);
  }

  // 5) Universal Web Search HTML Fallback (Bing + DuckDuckGo + Thumbnail Extraction)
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
