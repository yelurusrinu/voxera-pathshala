import type { Metadata, Viewport } from "next";
import { Figtree, Fraunces, Noto_Sans_Devanagari, Noto_Sans_Telugu } from "next/font/google";
import { DevLayoutCheck } from "@/components/DevLayoutCheck";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  axes: ["SOFT", "WONK", "opsz"],
});

const notoTelugu = Noto_Sans_Telugu({
  variable: "--font-telugu",
  subsets: ["telugu"],
  preload: false,
});

const notoDevanagari = Noto_Sans_Devanagari({
  variable: "--font-devanagari",
  subsets: ["devanagari"],
  preload: false,
});

export const metadata: Metadata = {
  title: { default: "Voxera Pathshala: NCERT books, read and explained", template: "%s · Voxera Pathshala" },
  description: "Open your NCERT textbook for Class 6 to 12. A voice tutor reads it aloud, explains it in English or Hindi, and answers your doubts.",
  applicationName: "Voxera",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbf6ec" },
    { media: "(prefers-color-scheme: dark)", color: "#12161c" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${figtree.variable} ${fraunces.variable} ${notoTelugu.variable} ${notoDevanagari.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="h-full bg-bg text-ink">
        {children}
        <DevLayoutCheck />
      </body>
    </html>
  );
}
