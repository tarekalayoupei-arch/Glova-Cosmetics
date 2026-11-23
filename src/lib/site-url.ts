export function siteUrl() {
  const value = process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || "https://glova.example";
  return value.replace(/\/$/, "");
}
