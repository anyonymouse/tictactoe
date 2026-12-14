import type { Metadata } from "next";
import { Permanent_Marker, Plus_Jakarta_Sans } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import { Analytics } from "@vercel/analytics/next";
import { ThemePicker } from "@/components/ThemePicker";
import { DEFAULT_THEME_ID } from "@/config/themes";
import { THEME_KEY, redis } from "@/lib/redis";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
});

const permanentMarker = Permanent_Marker({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-marker",
});

export const metadata: Metadata = {
  title: "XO · Forehead Edition",
  description:
    "Multiplayer Tic-Tac-Toe drawn directly on a forehead with real-time sticker reactions and result memes.",
};

async function getServerDefaultTheme(): Promise<string> {
  try {
    const id = await redis.get<string>(THEME_KEY);
    return id || DEFAULT_THEME_ID;
  } catch {
    return DEFAULT_THEME_ID;
  }
}

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const defaultThemeId = await getServerDefaultTheme();

  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${permanentMarker.variable}`}
    >
      <body>
        <header className="topbar">
          <div className="topbar-inner">
            <Link href="/" className="brand">
              <span className="bindi-dot" aria-hidden="true" />
              <span>XO · Forehead Edition</span>
            </Link>

            <nav className="nav-links">
              <Link href="/">Home</Link>
            </nav>

            <ThemePicker defaultThemeId={defaultThemeId} />
          </div>
        </header>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
