export const dynamic = "force-dynamic";

type LookupResult = {
  found: boolean;
  title: string;
  brand: string;
  imageUrl: string;
  source?: string;
  googleUrl: string;
};

const STEP_TIMEOUT_MS = 3000;

const KNOWN_BEAUTY_BRANDS = [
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
  "d'Alba",
  "DALBA",
];

function cleanCode(raw: string | null): string {
  if (!raw) return "";
  return raw.trim().replace(/^\s*GLV-/i, "").trim();
}

function buildGoogleUrl(code: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(`${code} skincare cosmetics`)}`;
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
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : "";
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

function parseOpenFactsPayload(payload: unknown, code: string, source: string): LookupResult | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as {
    status?: number | string;
    product?: Record<string, unknown>;
  };
  if (record.status !== 1 && record.status !== "status_ok" && !record.product) return null;
  const product = record.product;
  if (!product || typeof product !== "object") return null;

  const rawBrand = typeof product.brands === "string" ? product.brands.split(",")[0].trim() : "";
  const rawTitle = [
    product.product_name_en,
    product.product_name,
    product.product_name_ko,
    product.generic_name_en,
    product.generic_name,
  ]
    .find((candidate): candidate is string => typeof candidate === "string" && candidate.trim().length > 0)
    ?.trim() ?? "";

  const imageUrl =
    sanitizeImageUrl(product.image_front_url) ||
    sanitizeImageUrl(product.image_url) ||
    sanitizeImageUrl(product.image_front_small_url);

  if (!rawTitle && !rawBrand) return null;

  return {
    found: true,
    title: rawTitle || rawBrand,
    brand: rawBrand,
    imageUrl,
    source,
    googleUrl: buildGoogleUrl(code),
  };
}

async function lookupOpenBeautyFacts(code: string): Promise<LookupResult | null> {
  const data = await fetchJsonWithTimeout(
    `https://world.openbeautyfacts.org/api/v2/product/${encodeURIComponent(code)}.json`,
    {
      Accept: "application/json",
      "User-Agent": "GlovaCosmeticsWMS/1.0 (https://glova.ae)",
    },
    STEP_TIMEOUT_MS,
  );
  return parseOpenFactsPayload(data, code, "Open Beauty Facts");
}

async function lookupOpenProductsFacts(code: string): Promise<LookupResult | null> {
  const data = await fetchJsonWithTimeout(
    `https://world.openproductsfacts.org/api/v2/product/${encodeURIComponent(code)}.json`,
    {
      Accept: "application/json",
      "User-Agent": "GlovaCosmeticsWMS/1.0 (https://glova.ae)",
    },
    STEP_TIMEOUT_MS,
  );
  return parseOpenFactsPayload(data, code, "Open Products Facts");
}

async function lookupUpcItemDb(code: string): Promise<LookupResult | null> {
  const payload = await fetchJsonWithTimeout(
    `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(code)}`,
    {
      Accept: "application/json",
      "User-Agent": "GlovaCosmeticsWMS/1.0",
    },
    STEP_TIMEOUT_MS,
  );
  if (!payload || typeof payload !== "object") return null;
  const items = (payload as { items?: unknown[] }).items;
  if (!Array.isArray(items) || items.length === 0) return null;
  const first = items[0];
  if (!first || typeof first !== "object") return null;

  const entry = first as {
    title?: unknown;
    brand?: unknown;
    images?: unknown;
  };

  const title = typeof entry.title === "string" ? entry.title.trim() : "";
  const brand = typeof entry.brand === "string" ? entry.brand.trim() : "";
  const images = Array.isArray(entry.images) ? entry.images.map(sanitizeImageUrl).filter(Boolean) : [];
  const imageUrl = images.find((url) => url.startsWith("https://")) ?? images[0] ?? "";

  if (!title && !brand) return null;

  return {
    found: true,
    title: title || brand,
    brand,
    imageUrl,
    source: "UPCitemdb",
    googleUrl: buildGoogleUrl(code),
  };
}

function extractBrandFromTitle(cleanTitle: string): { brand: string; productTitle: string } {
  // 1. Check bracketed [BRAND] Product Name pattern common in K-Beauty listings
  const bracketMatch = /^\[([^\]]{2,30})\]\s*(.+)$/.exec(cleanTitle);
  if (bracketMatch) {
    return {
      brand: bracketMatch[1].trim(),
      productTitle: bracketMatch[2].trim(),
    };
  }

  // 2. Check known K-Beauty / global skincare brands
  const upper = cleanTitle.toUpperCase();
  for (const known of KNOWN_BEAUTY_BRANDS) {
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

  // 3. Fallback: leading capitalized token if followed by separator or 2+ product words
  const dashSplit = /^([A-Za-z0-9.&'+ ]{2,24})\s+[-–—:]\s+(.{6,})$/.exec(cleanTitle);
  if (dashSplit && !/\d{6,}/.test(dashSplit[1])) {
    return {
      brand: dashSplit[1].trim(),
      productTitle: dashSplit[2].trim(),
    };
  }

  return { brand: "", productTitle: cleanTitle };
}

function cleanSearchTitle(raw: string, code: string): string {
  let text = raw
    // Remove barcode prefix/suffix like "8809643061032 - " or "(8809643061032)"
    .replace(new RegExp(`\\(?\\b${code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b\\)?`, "gi"), " ")
    .replace(/^\s*(?:EAN|UPC|Barcode|GTIN|SKU)\s*[:#-]?\s*/i, "")
    // Strip common storefront / marketplace suffixes
    .replace(/\s*[|\-–—:]\s*(?:Olive\s*Young|YesStyle|Stylevana|Jolse|StyleKorean|Soko\s*Glam|Amazon(?:\.[a-z.]+)?|eBay|Shopee|Lazada|Coupang|Watsons|Sephora|Noon|Namshi|Carrefour|iHerb|Lookfantastic|Cult\s*Beauty|Barcode\s*Lookup|UPCitemdb|EAN-Search|Open\s*Beauty\s*Facts|Incidecoder|Skinsort|Hwahae).*$/i, "")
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
  if (/^(?:no results|duckduckgo|barcode lookup|ean search|upc lookup|search results|access denied)/i.test(candidate)) {
    return false;
  }
  const alphaCount = (candidate.match(/[A-Za-z\u00C0-\u024F\uAC00-\uD7AF]/g) || []).length;
  return alphaCount >= 4;
}

async function lookupWebSearchSnippet(code: string): Promise<LookupResult | null> {
  const html = await fetchTextWithTimeout(
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(`${code} skincare`)}`,
    {
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "en-US,en;q=0.9",
      "User-Agent": "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
    },
    STEP_TIMEOUT_MS,
  );
  if (!html || /No\s+results\s+found/i.test(html)) return null;

  const candidates: string[] = [];
  const blocks = html.split(/class="result\s+results_links/i).slice(1, 10);
  for (const block of blocks) {
    if (!block.includes(code)) continue;
    const titleMatch = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    if (titleMatch) {
      const cleaned = cleanSearchTitle(decodeHtmlEntities(titleMatch[1]), code);
      if (isUsableProductCandidate(cleaned)) candidates.push(cleaned);
    }
  }

  if (candidates.length === 0) {
    const snippetRegex = /<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
    let sMatch: RegExpExecArray | null = snippetRegex.exec(html);
    while (sMatch && candidates.length < 4) {
      const decoded = decodeHtmlEntities(sMatch[1]);
      if (decoded.includes(code)) {
        const firstSentence = decoded.split(/[.|•]/)[0] || "";
        const cleaned = cleanSearchTitle(firstSentence, code);
        if (isUsableProductCandidate(cleaned)) {
          candidates.push(cleaned);
        }
      }
      sMatch = snippetRegex.exec(html);
    }
  }

  if (candidates.length === 0) return null;

  // Prefer a candidate that matches a known beauty brand if available
  const bestCandidate =
    candidates.find((cand) => KNOWN_BEAUTY_BRANDS.some((b) => cand.toUpperCase().includes(b.toUpperCase()))) ??
    candidates[0];

  const { brand, productTitle } = extractBrandFromTitle(bestCandidate);
  const finalTitle = productTitle || bestCandidate;
  if (!isUsableProductCandidate(finalTitle)) return null;

  return {
    found: true,
    title: finalTitle,
    brand,
    imageUrl: "",
    source: "Web Search",
    googleUrl: buildGoogleUrl(code),
  };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = cleanCode(searchParams.get("code"));
  const fallbackGoogleUrl = buildGoogleUrl(code || "skincare");

  if (!code || code.length < 4 || code.length > 64 || !/^[A-Za-z0-9._-]+$/.test(code)) {
    return Response.json({
      found: false,
      title: "",
      brand: "",
      imageUrl: "",
      googleUrl: fallbackGoogleUrl,
    } satisfies LookupResult);
  }

  // 1) Open Beauty Facts (3s timeout)
  const beautyMatch = await lookupOpenBeautyFacts(code);
  if (beautyMatch) return Response.json(beautyMatch);

  // 2) Open Products Facts (3s timeout)
  const productsMatch = await lookupOpenProductsFacts(code);
  if (productsMatch) return Response.json(productsMatch);

  // 3) UPCitemdb Trial (3s timeout)
  const upcMatch = await lookupUpcItemDb(code);
  if (upcMatch) return Response.json(upcMatch);

  // 4) DuckDuckGo HTML Web Search Snippet Fallback for Korean (880...) & unindexed cosmetics (3s timeout)
  const webSnippetMatch = await lookupWebSearchSnippet(code);
  if (webSnippetMatch) return Response.json(webSnippetMatch);

  return Response.json({
    found: false,
    title: "",
    brand: "",
    imageUrl: "",
    googleUrl: buildGoogleUrl(code),
  } satisfies LookupResult);
}
