import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Poppins, Cormorant_Garamond } from "next/font/google";
import { LanguageProvider } from "./LanguageProvider";
import "./globals.css";

const SITE_URL = "https://glova.ae";
const SITE_NAME = "Glova Cosmetics";
const SITE_DESCRIPTION =
  "100% Emirati-owned company based in Business Bay, Dubai, specializing in 300+ authentic Korean skincare and beauty products.";
const LOGO_URL = `${SITE_URL}/images/glova-logo.png`;
const HERO_URL = `${SITE_URL}/images/hero-beauty.jpg`;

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
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_NAME, template: `%s — ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    url: SITE_URL,
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    images: [
      { url: HERO_URL, alt: SITE_NAME },
      { url: LOGO_URL, width: 2600, height: 1212, alt: SITE_NAME },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    images: [HERO_URL, LOGO_URL],
  },
  robots: { index: true, follow: true },
};

/** Organization and WebSite structured data, so search results show the Glova logo next to the site name. */
const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: SITE_NAME,
      url: SITE_URL,
      logo: LOGO_URL,
      image: HERO_URL,
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: SITE_NAME,
      url: SITE_URL,
      publisher: { "@id": `${SITE_URL}/#organization` },
      inLanguage: ["en", "ar"],
    },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning className={`${poppins.variable} ${cormorant.variable}`}>
      <body className="font-sans antialiased bg-[#fdf0eb] text-[#4a2535]">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
        <LanguageProvider>{children}</LanguageProvider>
      </body>
    </html>
  );
}
