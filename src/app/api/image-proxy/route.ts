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

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const target = safeImageUrl(params.get("url"));
  // ?format=png = caller wants PNG bytes for spreadsheet embedding. The payload is always returned with
  // CORS enabled + correct content-type so the browser can untainted-rasterize WebP/JPEG to PNG.
  const wantsPng = (params.get("format") || "").toLowerCase() === "png";
  if (!target) return failure("Invalid image URL.", 400);

  try {
    const upstream = await fetch(target.toString(), {
      method: "GET",
      redirect: "follow",
      // Never let a slow or black-holing supplier CDN stall an export batch.
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
      headers: {
        // Present as a normal browser navigation to the supplier CDN.
        "User-Agent": BROWSER_USER_AGENT,
        Accept: "image/avif,image/webp,image/apng,image/png,image/jpeg,image/svg+xml,image/*;q=0.9,*/*;q=0.5",
        "Accept-Language": "en-US,en;q=0.9",
        Referer: `${target.protocol}//${target.host}/`,
        "Sec-Fetch-Dest": "image",
        "Sec-Fetch-Mode": "no-cors",
        "Sec-Fetch-Site": "cross-site",
      },
    });

    if (!upstream.ok) return failure("Upstream image is unavailable.", 502);

    const declared = (upstream.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const bytes = new Uint8Array(await upstream.arrayBuffer());
    // Guard against abusive payloads: a supplier image is never this large.
    if (bytes.byteLength > 8 * 1024 * 1024) return failure("Image too large.", 413);

    // Many supplier CDNs answer with a generic/absent content-type, so always confirm by magic bytes.
    // WebP/AVIF are valid here: the caller rasterizes them to PNG client-side (canvas), which Excel accepts.
    const sniffed = sniffImageType(bytes);
    if (declared && !declared.startsWith("image/") && !sniffed) return failure("URL is not an image.", 415);
    if (wantsPng && !sniffed && !declared.startsWith("image/")) return failure("URL is not an image.", 415);

    return new Response(bytes, {
      status: 200,
      headers: {
        // PNG / JPEG / WebP / GIF / SVG / AVIF are all served with their real type.
        "Content-Type": sniffed || (declared.startsWith("image/") ? declared : "image/jpeg"),
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "public, max-age=86400",
        "Cross-Origin-Resource-Policy": "cross-origin",
        ...CORS_HEADERS,
        // Hint for the caller/debug: the type the client must rasterize from.
        ...(wantsPng ? { "X-Image-Source-Type": sniffed || declared || "image/unknown" } : {}),
        "X-Content-Type-Options": "nosniff",
        Vary: "Accept",
      },
    });
  } catch {
    return failure("Could not fetch the image.", 502);
  }
}
