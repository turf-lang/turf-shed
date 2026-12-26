import type { Viewport } from "next";
import { Albert_Sans, Gabarito } from "next/font/google";
import type { ReactNode } from "react";
import { TopBar } from "./_ui/top-bar.tsx";
import "./globals.css";

const text = Albert_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-text" });
const heading = Gabarito({ subsets: ["latin", "latin-ext"], variable: "--font-heading" });

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f1f3f7" },
    { media: "(prefers-color-scheme: dark)", color: "#14161c" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${text.variable} ${heading.variable}`}>
      <body>
        <TopBar />
        <main className="column">{children}</main>
      </body>
    </html>
  );
}
