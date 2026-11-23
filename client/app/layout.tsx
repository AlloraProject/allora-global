import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { Providers } from "./providers";
import "./globals.css";

/*
 * The typefaces ship with the app (SIL Open Font License), so type never waits on a font CDN.
 * Inter Tight stands in for Helvetica Neue in titles on systems that do not have it.
 */
const display = localFont({ src: "./fonts/inter-tight-latin-wght-normal.woff2", weight: "100 900", variable: "--font-display-face", display: "swap" });
const body = localFont({ src: "./fonts/inter-latin-wght-normal.woff2", weight: "100 900", variable: "--font-inter", display: "swap" });
const mono = localFont({ src: "./fonts/jetbrains-mono-latin-wght-normal.woff2", weight: "100 800", variable: "--font-jetbrains-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Allora Global: plans that actually happen", template: "%s · Allora Global" },
  description:
    "Find your people, start groups and host meetups. Every plan shows its live chance of happening, forecast on the Allora Network. Call it, show up, and level up.",
  applicationName: "Allora Global",
};

export const viewport: Viewport = {
  themeColor: "#1b1611",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-cream focus:px-4 focus:py-2 focus:text-ink-950">
          Skip to content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
