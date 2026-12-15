import { NextResponse } from "next/server";
import { LANG_NAMES, askAI, describeProfile, parseJson } from "@/lib/ai";
import { guard, parseBody } from "@/lib/server/guard";
import { MatchBody } from "@/lib/server/schemas";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const caller = await guard(req, "ai-match", { user: { limit: 6, windowSec: 60 }, ip: { limit: 30, windowSec: 60 } });
  if (caller instanceof NextResponse) return caller;
  const body = await parseBody(req, MatchBody);
  if (body instanceof NextResponse) return body;
  const { me, candidates, lang } = body;
  const list = candidates.slice(0, 8);
  if (!list.length) return NextResponse.json({ results: [] });

  const system = `You are the matchmaker of a campus buddy program at Dankook University that connects Korean students with international students.
For each candidate, judge how well they fit the user (mutual help, language exchange, shared interests and hobbies they could do together) and write one warm, specific sentence explaining why they would be good buddies, plus one icebreaker question the user could open with.
Write the reason and icebreaker in ${LANG_NAMES[lang] ?? "English"}.
Reply with JSON only: {"results":[{"id":"...","score":0-100,"reason":"...","icebreaker":"..."}]}`;
  const user = `USER\n${describeProfile(me)}\n\nCANDIDATES\n${list
    .map((c) => `id: ${c.id}\n${describeProfile(c)}`)
    .join("\n---\n")}`;

  const parsed = parseJson<{ results: { id: string; score: number; reason: string; icebreaker: string }[] }>(
    await askAI(system, [{ role: "user", content: user }], 3000),
  );
  if (!parsed) return NextResponse.json({ results: [], ai: false });
  return NextResponse.json({ results: parsed.results, ai: true });
}
