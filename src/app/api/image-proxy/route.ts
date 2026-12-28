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

    const contentType = (upstream.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (contentType && !contentType.startsWith("image/")) return new Response("URL is not an image.", { status: 415 });

    const bytes = new Uint8Array(await upstream.arrayBuffer());
    // Guard against abusive payloads: a supplier image is never this large.
    if (bytes.byteLength > 8 * 1024 * 1024) return new Response("Image too large.", { status: 413 });

    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": contentType || "image/jpeg",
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
