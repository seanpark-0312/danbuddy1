import type { Metadata, Viewport } from "next";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";
import { LangProvider } from "@/lib/i18n";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import Analytics from "@/components/Analytics";
import { AUTHOR_EMAIL, AUTHOR_EN, AUTHOR_KO } from "@/lib/credit";

const SITE_URL = "https://danbuddy1-m163.vercel.app";
const SITE_TITLE = "DanBuddy 단버디 | 유학생·한국 학생 버디 매칭";
const SITE_DESC = "단국대 유학생과 한국 학생을 AI로 이어 주는 1:1 버디 채팅·화상 대화 플랫폼";
const OG_IMAGE = { url: "/og-image-v2.jpg", width: 1200, height: 630, alt: "단버디 DanBuddy _ 유학생과 한국 학생을 잇는 가장 쉬운 방법" };

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_TITLE,
  description: SITE_DESC,
  openGraph: {
    type: "website",
    url: "/",
    siteName: "DanBuddy 단버디",
    title: SITE_TITLE,
    description: SITE_DESC,
    locale: "ko_KR",
    images: [OG_IMAGE],
  },
  twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESC, images: [OG_IMAGE.url] },
  robots: { index: false, follow: false },
  authors: [{ name: `${AUTHOR_KO} (${AUTHOR_EN})`, url: `mailto:${AUTHOR_EMAIL}` }],
  creator: `${AUTHOR_KO} (${AUTHOR_EN})`,
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#00489b", colorScheme: "only light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="min-h-dvh antialiased">
        <LangProvider>
          <a
            href="#content"
            className="sr-only z-50 rounded-lg bg-brand-600 px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-3"
          >
            Skip to content
          </a>
          <Header />
          <div id="content">{children}</div>
          <Footer />
        </LangProvider>
        <Analytics />
      </body>
    </html>
  );
}
