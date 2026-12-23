export const dynamic = "force-dynamic";

type LookupResult = {
  found: boolean;
  title: string;
  brand: string;
  imageUrl: string;
};

const EMPTY_RESULT: LookupResult = {
  found: false,
  title: "",
  brand: "",
  imageUrl: "",
};

function cleanCode(raw: string | null): string {
  if (!raw) return "";
  return raw.trim().replace(/^\s*GLV-/i, "").trim();
}

function sanitizeImageUrl(url: unknown): string {
  if (typeof url !== "string") return "";
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : "";
}

async function fetchJsonWithTimeout(url: string, headers: Record<string, string>, timeoutMs = 4500): Promise<unknown> {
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

function parseOpenFactsPayload(payload: unknown): LookupResult | null {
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
  };
}

async function lookupOpenBeautyFacts(code: string): Promise<LookupResult | null> {
  const headers = {
    Accept: "application/json",
    "User-Agent": "GlovaCosmeticsWMS/1.0 (https://glova.ae)",
  };
  const beautyData = await fetchJsonWithTimeout(
    `https://world.openbeautyfacts.org/api/v2/product/${encodeURIComponent(code)}.json`,
    headers,
  );
  return parseOpenFactsPayload(beautyData);
}

async function lookupUpcItemDb(code: string): Promise<LookupResult | null> {
  const payload = await fetchJsonWithTimeout(
    `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(code)}`,
    {
      Accept: "application/json",
      "User-Agent": "GlovaCosmeticsWMS/1.0",
    },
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
  };
}

async function lookupOpenProductsFallback(code: string): Promise<LookupResult | null> {
  const headers = {
    Accept: "application/json",
    "User-Agent": "GlovaCosmeticsWMS/1.0 (https://glova.ae)",
  };
  const data = await fetchJsonWithTimeout(
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`,
    headers,
    3500,
  );
  return parseOpenFactsPayload(data);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = cleanCode(searchParams.get("code"));

  if (!code || code.length < 4 || code.length > 64 || !/^[A-Za-z0-9._-]+$/.test(code)) {
    return Response.json(EMPTY_RESULT);
  }

  // 1. Primary lookup: Open Beauty Facts
  const beautyMatch = await lookupOpenBeautyFacts(code);
  if (beautyMatch) {
    return Response.json(beautyMatch);
  }

  // 2. Fallback lookup: UPCitemdb public trial endpoint
  const upcMatch = await lookupUpcItemDb(code);
  if (upcMatch) {
    return Response.json(upcMatch);
  }

  // 3. Secondary OpenFacts safety net if UPCitemdb misses or rate-limits
  const openFactsFallback = await lookupOpenProductsFallback(code);
  if (openFactsFallback) {
    return Response.json(openFactsFallback);
  }

  return Response.json(EMPTY_RESULT);
}
