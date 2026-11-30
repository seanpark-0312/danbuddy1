"use client";
import { usePathname } from "next/navigation";
import { useLang, useT } from "@/lib/i18n";
import { AUTHOR_EMAIL, AUTHOR_EN, AUTHOR_KO, SITE_YEAR } from "@/lib/credit";

/**
 * A quiet credit line at the bottom of every page.
 * The chat room fills the whole screen, so the credit is left out there.
 */
export default function Footer() {
  const tr = useT();
  const { lang } = useLang();
  if (usePathname().startsWith("/chat/")) return null;
  const dot = <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>;
  return (
    <footer className="mt-10 border-t border-slate-200/80">
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-1 px-4 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center text-xs leading-relaxed text-slate-400 sm:flex-row sm:justify-between sm:gap-4 sm:px-6 sm:text-left">
        <p>
          © {SITE_YEAR} <span translate="no" className="font-semibold text-brand-900/70">DanBuddy</span>
          {dot}
          {tr("단국대학교 챔피언십 공모전 출품작", "Dankook University Championship entry")}
        </p>
        <p>
          {tr("사회과학대학", "College of Social Sciences")}
          {dot}
          {tr("미디어커뮤니케이션학부", "School of Media & Communication")}
          {dot}
          <span translate="no" className="font-medium text-slate-500">{lang === "ko" ? AUTHOR_KO : AUTHOR_EN}</span>
          <span aria-hidden="true" className="mx-1.5 hidden text-slate-300 sm:inline">·</span>
          <a href={`mailto:${AUTHOR_EMAIL}`} translate="no" className="mt-0.5 block rounded underline-offset-2 sm:mt-0 sm:inline transition hover:text-brand-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
            {AUTHOR_EMAIL}
          </a>
        </p>
      </div>
    </footer>
  );
}
