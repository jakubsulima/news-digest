import { getCurrentReader } from "@/lib/auth";
import { RecentPagesProvider } from "@/components/recent-pages";
import type { Metadata, Viewport } from "next";

import { MobileBottomNav } from "@/components/mobile-bottom-nav";
import { ReaderLocaleProvider } from "@/components/reader-locale-provider";
import { getReaderLocale } from "@/lib/reader-locale-server";

import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const english = (await getReaderLocale()) === "en";
  return {
    title: english ? "Daily News Digest" : "Przegląd dnia",
    description: english ? "Private news reader" : "Prywatny czytnik wiadomości",
    appleWebApp: {
      capable: true,
      title: english ? "News Digest" : "Przegląd dnia",
      statusBarStyle: "default",
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const themeInitScript = `
(() => {
  try {
    const stored = window.localStorage.getItem("reader-theme");
    const mode = stored === "light" || stored === "dark" || stored === "system" ? stored : "system";
    const dark = mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
  } catch {
  }
})();
`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [locale, user] = await Promise.all([getReaderLocale(), getCurrentReader()]);

  return (
    <html lang={locale} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <ReaderLocaleProvider locale={locale}>
          <RecentPagesProvider account={user?.id} locale={locale}>
            {children}
          </RecentPagesProvider>
          <MobileBottomNav />
        </ReaderLocaleProvider>
      </body>
    </html>
  );
}
