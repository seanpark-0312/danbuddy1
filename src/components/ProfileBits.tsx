"use client";
import { pickLabel, useLang, useT } from "@/lib/i18n";
import { GOALS, HOBBIES, INTERESTS, LEVELS, type Profile } from "@/lib/types";

export function useLabels() {
  const { lang } = useLang();
  const tr = useT();
  const pick = (x: { ko: string; en: string; ja?: string; zh?: string }) => pickLabel(x, lang);
  return {
    interest: (k: string) => {
      const i = INTERESTS.find((x) => x.key === k);
      return i ? pick(i) : k;
    },
    hobby: (k: string) => {
      const h = HOBBIES.find((x) => x.key === k);
      return h ? pick(h) : k;
    },
    goal: (p: Profile, k: string) => {
      const g = GOALS[p.role].find((x) => x.key === k);
      return g ? pick(g) : k;
    },
    level: (k: string) => {
      const l = LEVELS.find((x) => x.key === k);
      return l ? pick(l) : k;
    },
    role: (p: Profile) =>
      p.role === "korean" ? tr("한국 학생", "Korean student") : tr("유학생", "International student"),
  };
}

// soft navy + sky gradients (A-2 design), picked per person so avatars differ
const TONES = [
  "radial-gradient(circle at 30% 25%, #7cc3f2, #2f7bd0 55%, #00489b)",
  "radial-gradient(circle at 70% 20%, #5aa9e6, #1d5fb0 60%, #0b2447)",
  "radial-gradient(circle at 25% 75%, #9fd3f5, #3b82c8 55%, #00489b)",
  "radial-gradient(circle at 60% 30%, #7cc3f2, #00489b 70%)",
];

export function Avatar({ p, size = "md" }: { p: Profile; size?: "sm" | "md" | "lg" }) {
  const cls = size === "lg" ? "h-14 w-14 text-xl" : size === "sm" ? "h-8 w-8 text-xs" : "h-11 w-11 text-base";
  const tone = TONES[[...p.id].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length];
  const initial = [...p.nickname.trim()][0]?.toUpperCase() ?? "?";
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-full font-semibold text-white ${cls}`} style={{ background: tone }}>
      {initial}
    </span>
  );
}

/** Hobby tags for a profile card: listed hobbies plus the free-text one. Shared hobbies are highlighted. */
export function HobbyTags({ p, shared = [] }: { p: Profile; shared?: string[] }) {
  const l = useLabels();
  const list = p.hobbies ?? [];
  const note = p.hobbyNote?.trim();
  if (!list.length && !note) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {list.map((k) => (
        <span
          key={k}
          className={`rounded border px-1.5 py-0.5 text-xs ${shared.includes(k) ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-600"}`}
        >
          <span aria-hidden>{HOBBIES.find((h) => h.key === k)?.icon}</span> {l.hobby(k)}
        </span>
      ))}
      {note && <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-xs text-slate-600">{note}</span>}
    </div>
  );
}

export function RoleBadge({ p }: { p: Profile }) {
  const l = useLabels();
  return (
    <span
      className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold ${
        p.role === "korean" ? "bg-brand-50 text-brand-700" : "bg-slate-100 text-slate-700"
      }`}
    >
      {l.role(p)}
    </span>
  );
}
