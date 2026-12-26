import type { Metadata, Viewport } from "next";
import { Anek_Devanagari, Anek_Latin } from "next/font/google";
import { SITE } from "@/web/site";
import "./globals.css";

/** One family for both scripts, so English and Hindi look alike in the same reply. */
const anek = Anek_Latin({
  subsets: ["latin", "latin-ext"],
  axes: ["wdth"],
  variable: "--font-anek",
});
const anekHindi = Anek_Devanagari({
  subsets: ["devanagari"],
  axes: ["wdth"],
  variable: "--font-anek-hindi",
});

const description =
  "Order food by chat in English, Hindi or Hinglish. Genie knows your diet and allergies, and orders only when you say yes.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "Twiggy Genie: order food by chat", template: "%s | Twiggy Genie" },
  description,
  openGraph: { title: "Twiggy Genie", description, type: "website" },
};

export const viewport: Viewport = {
  themeColor: "#107049",
};

/** Runs before the page is drawn, so a saved dark mode doesn't flash white first. */
const applyTheme = `try{if(localStorage.getItem("theme")==="dark")document.documentElement.dataset.theme="dark"}catch{}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${anek.variable} ${anekHindi.variable} h-full scroll-smooth antialiased motion-reduce:scroll-auto`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: applyTheme }} />
      </head>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
