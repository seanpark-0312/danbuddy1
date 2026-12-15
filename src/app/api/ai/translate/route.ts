import { NextResponse } from "next/server";
import { LANG_NAMES, callAI, parseJson } from "@/lib/ai";
import { guard, parseBody } from "@/lib/server/guard";
import { TranslateBody } from "@/lib/server/schemas";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const caller = await guard(req, "ai-translate", { user: { limit: 30, windowSec: 60 }, ip: { limit: 120, windowSec: 60 } });
  if (caller instanceof NextResponse) return caller;
  const body = await parseBody(req, TranslateBody);
  if (body instanceof NextResponse) return body;
  const { text, target } = body;
  if (!text?.trim()) return NextResponse.json({ text: "" });
  const lang = LANG_NAMES[target] ?? "English";
  const system = `Translate the user's chat message into natural, casual ${lang} as a university student would say it. Keep emojis. If it is already in ${lang}, lightly correct it instead.
After the translation, add one short learning tip in parentheses only if there is an expression worth learning (slang, idiom, honorific). Reply with JSON only: {"text":"...","tip":"..." }`;
  const r = await callAI(system, [{ role: "user", content: text.slice(0, 1000) }], 1500, 12000);
  const parsed = parseJson<{ text: string; tip?: string }>(r.text);
  if (!parsed) return NextResponse.json({ text: null, ai: false, error: r.error ?? "api" });
  return NextResponse.json({ text: parsed.text, tip: parsed.tip || "", ai: true });
}
