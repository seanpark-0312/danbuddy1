import { NextResponse } from "next/server";
import { guard } from "@/lib/server/guard";

export const dynamic = "force-dynamic";

type Ice = { urls: string | string[]; username?: string; credential?: string };

/**
 * ICE servers for video calls. STUN alone only works when both people are on networks that allow
 * direct P2P (e.g. the same Wi-Fi). Across different networks (mobile data, home routers, campus NAT)
 * the media must go through a TURN relay, so we hand out short-lived TURN credentials here.
 * Secrets stay on the server. Supported, in order:
 *  1. Cloudflare Realtime TURN: CLOUDFLARE_TURN_KEY_ID + CLOUDFLARE_TURN_API_TOKEN
 *  2. Metered.ca: METERED_TURN_USERNAME + METERED_TURN_CREDENTIAL (static credential from the dashboard)
 *     or METERED_DOMAIN (e.g. danbuddy.metered.live) + METERED_API_KEY
 *  3. Static TURN: TURN_URL (comma separated) + TURN_USERNAME + TURN_CREDENTIAL (or the NEXT_PUBLIC_ variants)
 */
/** How long issued TURN credentials stay valid. The client refetches after 50 minutes. */
const TTL_SEC = 3600;

const STUN: Ice = { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] };

async function cloudflare(): Promise<Ice[] | null> {
  const id = process.env.CLOUDFLARE_TURN_KEY_ID;
  const token = process.env.CLOUDFLARE_TURN_API_TOKEN;
  if (!id || !token) return null;
  const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ttl: TTL_SEC }),
    cache: "no-store",
  });
  if (!r.ok) throw new Error(`cloudflare ${r.status}`);
  const j = (await r.json()) as { iceServers: Ice | Ice[] };
  const list = Array.isArray(j.iceServers) ? j.iceServers : [j.iceServers];
  // Port 53 is blocked by most browsers; drop those URLs to avoid slow failed attempts.
  return list.map((s) => ({ ...s, urls: ([] as string[]).concat(s.urls).filter((u) => !/:53(\?|$)/.test(u)) }));
}

function meteredStatic(): Ice[] | null {
  const username = process.env.METERED_TURN_USERNAME?.trim();
  const credential = process.env.METERED_TURN_CREDENTIAL?.trim();
  if (!username || !credential) return null;
  return [
    { urls: "stun:stun.relay.metered.ca:80" },
    ...[
      "turn:global.relay.metered.ca:80",
      "turn:global.relay.metered.ca:80?transport=tcp",
      "turn:global.relay.metered.ca:443",
      "turns:global.relay.metered.ca:443?transport=tcp",
    ].map((urls) => ({ urls, username, credential })),
  ];
}

async function metered(): Promise<Ice[] | null> {
  const domain = process.env.METERED_DOMAIN;
  const key = process.env.METERED_API_KEY;
  if (!domain || !key) return null;
  const r = await fetch(`https://${domain.replace(/^https?:\/\//, "")}/api/v1/turn/credentials?apiKey=${encodeURIComponent(key)}`, { cache: "no-store" });
  if (!r.ok) throw new Error(`metered ${r.status}`);
  return (await r.json()) as Ice[];
}

function staticTurn(): Ice[] | null {
  const url = process.env.TURN_URL ?? process.env.NEXT_PUBLIC_TURN_URL;
  if (!url) return null;
  return [
    {
      urls: url.split(",").map((u) => u.trim()).filter(Boolean),
      username: process.env.TURN_USERNAME ?? process.env.NEXT_PUBLIC_TURN_USERNAME,
      credential: process.env.TURN_CREDENTIAL ?? process.env.NEXT_PUBLIC_TURN_CREDENTIAL,
    },
  ];
}

export async function GET(req: Request) {
  // TURN relays cost bandwidth, so credentials only go to signed-in users, a few times a minute
  const caller = await guard(req, "turn", { user: { limit: 10, windowSec: 60 }, ip: { limit: 60, windowSec: 60 } });
  if (caller instanceof NextResponse) return caller;

  for (const [name, get] of [["cloudflare", cloudflare], ["metered", metered]] as const) {
    try {
      const turn = await get();
      if (turn?.length) return NextResponse.json({ iceServers: [STUN, ...turn], turn: name });
    } catch (e) {
      console.error("[turn]", name, e);
    }
  }
  const s = meteredStatic() ?? staticTurn();
  return NextResponse.json({ iceServers: s ? [STUN, ...s] : [STUN], turn: s ? (meteredStatic() ? "metered" : "static") : null });
}
