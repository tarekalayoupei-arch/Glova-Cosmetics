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

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const target = safeImageUrl(params.get("url"));
  // ?format=png = spreadsheet embedding: the server returns ready-to-embed PNG bytes, no browser canvas.
  const wantsPng = (params.get("format") || "").toLowerCase() === "png";
  if (!target) return failure("Invalid image URL.", 400);

  try {
    const upstream = await fetch(target.toString(), {
      method: "GET",
      redirect: "follow",
      // Export batches run many of these at once, so never let a black-holing CDN stall the request.
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
      headers: {
        // Present as a normal Chrome navigation to the supplier CDN.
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
    const sniffed = sniffImageType(bytes);

    if (wantsPng) {
      // Under format=png, sharp is the authority on whether the payload is a decodable image: anything it
      // rejects (corrupt bytes, unsupported vector, truncated download) comes back as a clean 422 so the
      // exporter can skip that row instead of embedding bytes Excel would refuse.
      const png = await convertToPng(bytes);
      if (!png) return failure("Could not convert this image to PNG.", 422);
      return new Response(new Uint8Array(png), {
        status: 200,
        headers: {
          "Content-Type": "image/png",
          "Content-Length": String(png.byteLength),
          "Cache-Control": "public, max-age=86400",
          "Cross-Origin-Resource-Policy": "cross-origin",
          ...CORS_HEADERS,
          "X-Image-Source-Type": sniffed || declared || "image/unknown",
          "X-Converted-By": "sharp",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    if (declared && !declared.startsWith("image/") && !sniffed) return failure("URL is not an image.", 415);

    return new Response(bytes, {
      status: 200,
      headers: {
        // Plain image mode still serves the real type (PNG / JPEG / WebP / GIF / SVG / AVIF).
        "Content-Type": sniffed || (declared.startsWith("image/") ? declared : "image/jpeg"),
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "public, max-age=86400",
        "Cross-Origin-Resource-Policy": "cross-origin",
        ...CORS_HEADERS,
        "X-Content-Type-Options": "nosniff",
        Vary: "Accept",
      },
    });
  } catch {
    return failure("Could not fetch the image.", 502);
  }
}
