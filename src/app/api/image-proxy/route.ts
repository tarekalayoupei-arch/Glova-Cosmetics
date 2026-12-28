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

export async function GET(request: Request) {
  const target = safeImageUrl(new URL(request.url).searchParams.get("url"));
  if (!target) return new Response("Invalid image URL.", { status: 400 });

  try {
    const upstream = await fetch(target.toString(), {
      method: "GET",
      redirect: "follow",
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

    if (!upstream.ok) return new Response("Upstream image is unavailable.", { status: 502 });

    const declared = (upstream.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const bytes = new Uint8Array(await upstream.arrayBuffer());
    // Guard against abusive payloads: a supplier image is never this large.
    if (bytes.byteLength > 8 * 1024 * 1024) return new Response("Image too large.", { status: 413 });

    // Many supplier CDNs answer with a generic/absent content-type, so always confirm by magic bytes.
    const sniffed = sniffImageType(bytes);
    if (declared && !declared.startsWith("image/") && !sniffed) return new Response("URL is not an image.", { status: 415 });

    return new Response(bytes, {
      status: 200,
      headers: {
        // PNG / JPEG / WebP / GIF / SVG / AVIF are all served with their real type.
        "Content-Type": sniffed || (declared.startsWith("image/") ? declared : "image/jpeg"),
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "public, max-age=86400",
        // The admin <img> tags are same-origin, but keep the response embeddable regardless.
        "Cross-Origin-Resource-Policy": "cross-origin",
        "X-Content-Type-Options": "nosniff",
        Vary: "Accept",
      },
    });
  } catch {
    return new Response("Could not fetch the image.", { status: 502 });
  }
}
