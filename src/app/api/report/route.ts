import { NextResponse } from "next/server";
import { guard, parseBody, supabaseAs } from "@/lib/server/guard";
import { ReportBody } from "@/lib/server/schemas";

export const dynamic = "force-dynamic";

/**
 * Report the other person in a room. The reporter is whoever the access token belongs to, and the
 * reported person is read from the rooms table (only a member of the room can see its row),
 * so neither can be made up by the client.
 */
export async function POST(req: Request) {
  const caller = await guard(req, "report", { user: { limit: 5, windowSec: 600 }, ip: { limit: 30, windowSec: 600 } });
  if (caller instanceof NextResponse) return caller;
  const body = await parseBody(req, ReportBody);
  if (body instanceof NextResponse) return body;

  let reported: string | null = null;
  const sb = caller.token ? supabaseAs(caller.token) : null;
  if (sb) {
    const { data, error } = await sb.from("rooms").select("host, guest").eq("id", body.roomId).maybeSingle();
    if (error) {
      console.error("[report] rooms", error.message);
      return NextResponse.json({ error: "server" }, { status: 500 });
    }
    if (!data || (data.host !== caller.uid && data.guest !== caller.uid)) return NextResponse.json({ error: "not-in-room" }, { status: 403 });
    reported = data.host === caller.uid ? data.guest : data.host;
  }

  console.warn("[report]", JSON.stringify({ roomId: body.roomId, reporter: caller.uid, reported, reason: body.reason, at: new Date().toISOString() }));
  return NextResponse.json({ ok: true });
}
