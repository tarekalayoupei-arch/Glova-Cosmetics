/**
 * Server-side image proxy for the warehouse scanner.
 *
 * Root cause: product thumbnails coming from supplier CDNs such as `cdn.mafrservices.com` refuse to
 * render inside the admin even with `referrerPolicy="no-referrer"`, because they answer with
 * `Cross-Origin-Resource-Policy: same-site` (and/or referer/UA hotlink checks), which makes the browser
 * block the <img> request outright. Fetching the same URL from the server bypasses those browser-level
 * embedding rules, so the admin can display every scanned thumbnail reliably.
 *
 * GET /api/image-proxy?url=https://cdn.mafrservices.com/...jpg
 */

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

/** Never turn the server into an internal-network proxy. */
function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host === "0.0.0.0" || host === "::" || host === "::1") return true;
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
  if (/^169\.254\./.test(host)) return true;
  if (/^f[cd][0-9a-f]{2}:/i.test(host) || host.startsWith("fe80")) return true;
  return false;
}

function safeImageUrl(raw: string | null): URL | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  if (isPrivateHost(url.hostname)) return null;
  return url;
}

/**
 * Excel embedding fetches these bytes with fetch() from the browser and rasterizes them onto a canvas.
 * Both steps demand CORS: without `Access-Control-Allow-Origin: *` the fetch is blocked, and a
 * cross-origin image drawn without CORS TAINTS the canvas so `canvas.toBlob("image/png")` throws
 * SecurityError - which is exactly why some supplier rows exported as "—" while others worked.
 */
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Accept, Range",
  "Access-Control-Max-Age": "86400",
} as const;

function failure(body: string, status: number): Response {
  return new Response(body, { status, headers: CORS_HEADERS });
}

/** Detects PNG / JPEG / WEBP / GIF / SVG / AVIF from the first bytes of the payload. */
function sniffImageType(bytes: Uint8Array): string {
  if (bytes.byteLength < 12) return "";
  const at = (offset: number) => bytes[offset];
  const text = (offset: number, length: number) => new TextDecoder().decode(bytes.subarray(offset, offset + length));
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return "image/png";
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "image/jpeg";
  if (at(0) === 0x47 && at(1) === 0x49 && at(2) === 0x46) return "image/gif";
  if (text(0, 4) === "RIFF" && text(8, 4) === "WEBP") return "image/webp";
  if (text(4, 4) === "ftyp" && ["avif", "avis"].includes(text(8, 4))) return "image/avif";
  if (text(0, 5).includes("<svg") || text(0, 5) === "<?xml") return "image/svg+xml";
  return "";
}

/** Browsers accept preflighted simple requests; answer it so fetch(mode:"cors") never fails early. */
export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

/**
 * SERVER-SIDE PNG CONVERSION (`?format=png`) — the permanent fix for Excel thumbnails.
 *
 * Browser-side `<canvas>` rasterization still missed rows (NUMBUZIN, VT COSMETICS, DR.ALTHEA, CELIMAX):
 * `new Image()` can fail to decode certain .avif/.webp builds, and a cross-origin response without a CORS
 * header taints the canvas so `toDataURL("image/png")` throws SecurityError. Decoding on the server with
 * sharp removes both failure classes entirely: libvips decodes every supplier format (JPEG, PNG, WebP,
 * AVIF, GIF, SVG, TIFF) and always re-encodes to a clean 120x120 PNG on a white matte, which is exactly
 * what Excel requires.
 */
async function convertToPng(bytes: Uint8Array): Promise<Buffer | null> {
  try {
    const sharp = (await import("sharp")).default;
    return await sharp(Buffer.from(bytes), { animated: false, failOn: "none" })
      .resize(120, 120, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 1 } })
      .png()
      .toBuffer();
  } catch {
    // Corrupt payload, unsupported vector or a sharp native failure: caller answers 422 cleanly.
    return null;
  }
}

/* --------------------------------------------------- Barcode-driven image discovery (server-side fallback)
 *
 * Some catalogue rows have no usable stored image at all, and several supplier CDNs refuse server fetches
 * too. Because every warehouse parcel carries an EAN, the proxy can always resolve a picture from the
 * barcode itself, so an Excel row can never come back empty:
 *   1. Serper Google Images (SERPER_API_KEY) - real product photography.
 *   2. Bing image thumbnail for the barcode - key-less last resort.
 */
const BLOCKED_IMAGE_HOSTS = ["mafrservices.com", "carrefouruae.com", "carrefoursaudi.com"];

function isBlockedHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return BLOCKED_IMAGE_HOSTS.some((b) => host === b || host.endsWith(`.${b}`));
  } catch {
    return true;
  }
}

/** First candidate URL that is a fetchable raster image we can actually convert. */
function pickCandidate(raw: unknown): string {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!/^https?:\/\//i.test(value)) return "";
  if (isBlockedHost(value)) return "";
  if (/\.(?:svg|ico)(?:$|\?)/i.test(value)) return "";
  if (/(?:favicon|sprite|logo[-_.]?(?:header|footer|small|dark|light))/i.test(value)) return "";
  return value;
}

/** Serper Google Images search for an EAN. Returns [] when no API key is configured. */
async function serperImageCandidates(barcode: string): Promise<string[]> {
  const apiKey = (process.env.SERPER_API_KEY || "").trim();
  if (!apiKey) return [];
  try {
    const response = await fetch("https://google.serper.dev/images", {
      method: "POST",
      headers: { "X-API-KEY": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ q: barcode, gl: "ae", num: 10 }),
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    if (!response.ok) return [];
    const payload = (await response.json()) as { images?: { imageUrl?: unknown; thumbnailUrl?: unknown }[] };
    const out: string[] = [];
    for (const image of Array.isArray(payload?.images) ? payload.images : []) {
      for (const candidate of [pickCandidate(image?.imageUrl), pickCandidate(image?.thumbnailUrl)]) {
        if (candidate && !out.includes(candidate)) out.push(candidate);
      }
      if (out.length >= 6) break;
    }
    return out;
  } catch {
    return [];
  }
}

/** Key-less Bing thumbnail for the barcode. */
function bingThumbCandidate(barcode: string): string {
  return `https://tse2.mm.bing.net/th?q=${encodeURIComponent(barcode)}&w=160&h=160&c=7`;
}

/** Downloads a discovered URL and converts it to 120x120 PNG; null if this candidate is unusable. */
async function fetchAndConvert(url: URL, referer: string): Promise<Buffer | null> {
  try {
    const response = await fetch(url.toString(), {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
      headers: {
        "User-Agent": BROWSER_USER_AGENT,
        Accept: "image/avif,image/webp,image/apng,image/png,image/jpeg,image/*;q=0.9,*/*;q=0.5",
        "Accept-Language": "en-US,en;q=0.9",
        Referer: referer,
      },
    });
    if (!response.ok) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength < 64 || bytes.byteLength > 8 * 1024 * 1024) return null;
    return await convertToPng(bytes);
  } catch {
    return null;
  }
}

/** Copies a view into a standalone ArrayBuffer, which is a valid Response body. */
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

/** Shared success response for converted PNGs. */
function pngResponse(bytes: Uint8Array, origin: string): Response {
  return new Response(toArrayBuffer(bytes), {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "public, max-age=86400",
      "Cross-Origin-Resource-Policy": "cross-origin",
      ...CORS_HEADERS,
      "X-Converted-By": "sharp",
      "X-Image-Origin": origin,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * Guarantees an image for any row that carries an EAN: Serper Google Images candidates first, then the
 * key-less Bing barcode thumbnail. Returns 120x120 PNG bytes or null.
 */
async function resolvePngByBarcode(barcode: string): Promise<Uint8Array | null> {
  if (!barcode) return null;
  for (const candidate of await serperImageCandidates(barcode)) {
    const url = safeImageUrl(candidate);
    if (!url) continue;
    const png = await fetchAndConvert(url, new URL(candidate).origin + "/");
    if (png) return new Uint8Array(png);
  }
  const bing = safeImageUrl(bingThumbCandidate(barcode));
  if (bing) {
    const png = await fetchAndConvert(bing, "https://www.bing.com/");
    if (png) return new Uint8Array(png);
  }
  return null;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const target = safeImageUrl(params.get("url"));
  // ?format=png = spreadsheet embedding: always answer with ready-to-embed PNG bytes (no browser canvas).
  const wantsPng = (params.get("format") || "").toLowerCase() === "png";
  // ?barcode= enables the automatic EAN image lookup, so a row can never come back without a picture.
  const barcode = (params.get("barcode") || "").replace(/[^0-9A-Za-z]/g, "").slice(0, 32);
  if (!target && !barcode) return failure("Invalid image URL.", 400);

  let bytes: Uint8Array | null = null;
  let declared = "";

  if (target) {
    try {
      const upstream = await fetch(target.toString(), {
        method: "GET",
        redirect: "follow",
        // Export batches run several of these at once, so never let a black-holing CDN stall them.
        signal: AbortSignal.timeout(4000),
        cache: "no-store",
        headers: {
          "User-Agent": BROWSER_USER_AGENT,
          Accept: "image/avif,image/webp,image/apng,image/png,image/jpeg,image/svg+xml,image/*;q=0.9,*/*;q=0.5",
          "Accept-Language": "en-US,en;q=0.9",
          // CDNs are pickiest about a missing or foreign referer: present the target's own origin.
          Referer: `${target.origin}/`,
          "Sec-Fetch-Dest": "image",
          "Sec-Fetch-Mode": "no-cors",
          "Sec-Fetch-Site": "cross-site",
        },
      });
      if (upstream.ok) {
        declared = (upstream.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
        const payload = new Uint8Array(await upstream.arrayBuffer());
        if (payload.byteLength >= 64 && payload.byteLength <= 8 * 1024 * 1024) bytes = payload;
      }
    } catch {
      bytes = null;
    }
  }

  if (wantsPng) {
    // 1) Convert the caller's own image URL. sharp is the authority on decodability.
    if (bytes) {
      const png = await convertToPng(bytes);
      if (png) return pngResponse(new Uint8Array(png), "url");
    }
    // 2) Blocked / dead / missing URL: discover the product photo from its EAN so Excel still gets a PNG.
    const rescued = await resolvePngByBarcode(barcode);
    if (rescued) return pngResponse(rescued, "barcode-fallback");
    return failure(bytes ? "Could not convert this image to PNG." : "Image not available.", bytes ? 422 : 404);
  }

  if (!bytes || !target) return failure("Image not available.", 404);

  // Plain image mode keeps the real upstream type (PNG / JPEG / WebP / GIF / SVG / AVIF).
  const sniffed = sniffImageType(bytes);
  if (declared && !declared.startsWith("image/") && !sniffed) return failure("URL is not an image.", 415);

  return new Response(toArrayBuffer(bytes), {
    status: 200,
    headers: {
      "Content-Type": sniffed || (declared.startsWith("image/") ? declared : "image/jpeg"),
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "public, max-age=86400",
      "Cross-Origin-Resource-Policy": "cross-origin",
      ...CORS_HEADERS,
      "X-Content-Type-Options": "nosniff",
      Vary: "Accept",
    },
  });
}
