import type { Metadata } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import { siteUrl } from "@/lib/site-url";
import { LanguageProvider } from "./LanguageProvider";
import "./globals.css";

const poppins = localFont({
  src: [
    { path: "./fonts/poppins-latin-300-normal.woff2", weight: "300", style: "normal" },
    { path: "./fonts/poppins-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/poppins-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/poppins-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
  display: "swap",
  variable: "--font-poppins",
});

const cormorant = localFont({
  src: [
    { path: "./fonts/cormorant-garamond-latin-wght-normal.woff2", weight: "300 700", style: "normal" },
    { path: "./fonts/cormorant-garamond-latin-wght-italic.woff2", weight: "300 700", style: "italic" },
  ],
  display: "swap",
  adjustFontFallback: "Times New Roman",
  variable: "--font-cormorant",
});

// Poppins and Cormorant carry no Arabic glyphs, so IBM Plex Sans Arabic sits
// behind them in the stack and the browser falls back per glyph.
const arabic = localFont({
  src: [
    { path: "./fonts/ibm-plex-sans-arabic-300-normal.woff2", weight: "300", style: "normal" },
    { path: "./fonts/ibm-plex-sans-arabic-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-sans-arabic-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-sans-arabic-600-normal.woff2", weight: "600", style: "normal" },
  ],
  display: "swap",
  variable: "--font-arabic",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "Glova Cosmetics L.L.C — Authentic Korean Beauty in Dubai", template: "%s | Glova Cosmetics" },
  description:
    "100% Emirati-owned company based in Business Bay, Dubai, specializing in 300+ authentic Korean skincare, hair care, sun care, and lip care products.",
  openGraph: { type: "website", siteName: "Glova Cosmetics", images: ["/images/glova-logo.png"] },
  twitter: { card: "summary_large_image", images: ["/images/glova-logo.png"] },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // lang and dir are managed by LanguageProvider once the visitor picks a language.
    <html lang="en" dir="ltr" suppressHydrationWarning className={`${poppins.variable} ${cormorant.variable} ${arabic.variable}`}>
      <body className="font-sans antialiased bg-[#fdf0eb] text-[#4a2535]">
        <LanguageProvider>{children}</LanguageProvider>
      </body>
    </html>
  );
}
