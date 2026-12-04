import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Poppins, Cormorant_Garamond } from "next/font/google";
import { siteUrl } from "@/lib/site-url";
import { LanguageProvider } from "./LanguageProvider";
import "./globals.css";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  variable: "--font-sans",
});

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-serif",
});

// "only light" asks Chromium's forced dark theme (Chrome, Samsung Internet, Android WebView) to keep the cream palette as designed.
export const viewport: Viewport = { colorScheme: "only light" };

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "Glova Cosmetics L.L.C — Authentic Korean Beauty in Dubai", template: "%s — Glova Cosmetics" },
  description:
    "100% Emirati-owned company based in Business Bay, Dubai, specializing in 300+ authentic Korean skincare and beauty products.",
  openGraph: { type: "website", siteName: "Glova Cosmetics", images: ["/images/glova-logo.png"] },
  twitter: { card: "summary_large_image", images: ["/images/glova-logo.png"] },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning className={`${poppins.variable} ${cormorant.variable}`}>
      <body className="font-sans antialiased bg-[#fdf0eb] text-[#4a2535]">
        <LanguageProvider>{children}</LanguageProvider>
      </body>
    </html>
  );
}
