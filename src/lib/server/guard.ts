import "server-only";
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import { rateLimit, type Limit } from "./rateLimit";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let verifier: SupabaseClient | null = null;
function getVerifier() {
  if (!SUPABASE_URL || !SUPABASE_KEY) return null;
  verifier ??= createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  return verifier;
}

/** A Supabase client that acts as the caller, so RLS applies to what it reads. */
export function supabaseAs(token: string) {
  if (!SUPABASE_URL || !SUPABASE_KEY) return null;
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

export function clientIp(req: Request) {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "unknown").trim();
}

export interface Caller {
  uid: string;
  token: string;
}

/**
 * Checks the caller's Supabase access token (Authorization: Bearer …) and applies the rate limits.
 * Returns the caller, or a ready 401 / 429 / 503 response.
 *
 * Without Supabase configured (local demo mode) calls are let through, but only outside production.
 */
export async function guard(req: Request, bucket: string, limits: { user: Limit; ip: Limit }): Promise<Caller | NextResponse> {
  const ip = clientIp(req);
  // The IP limit runs first, before any token work, so floods are cheap to turn away.
  const byIp = await rateLimit(`${bucket}:ip:${ip}`, limits.ip);
  if (!byIp.ok) return tooMany(byIp.reset);

  const sb = getVerifier();
  let caller: Caller;
  if (!sb) {
    if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "auth-not-configured" }, { status: 503 });
    caller = { uid: `demo-${ip}`, token: "" };
  } else {
    const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    // getClaims verifies the JWT signature (locally with the project's JWKS when it uses
    // asymmetric signing keys, otherwise by asking Supabase Auth) and its expiry.
    let uid: string | undefined;
    try {
      const { data, error } = await sb.auth.getClaims(token);
      if (!error && data?.claims?.role === "authenticated") uid = data.claims.sub;
    } catch (e) {
      console.error("[auth] token check failed", e instanceof Error ? e.message : e);
    }
    if (!uid) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    caller = { uid, token };
  }

  const byUser = await rateLimit(`${bucket}:user:${caller.uid}`, limits.user);
  if (!byUser.ok) return tooMany(byUser.reset);
  return caller;
}

function tooMany(reset: number) {
  const retry = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
  return NextResponse.json({ error: "rate-limited" }, { status: 429, headers: { "Retry-After": String(retry) } });
}

/** Parses the JSON body with a zod schema. Returns the data, or a ready 400 response. */
export async function parseBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S> | NextResponse> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid-json" }, { status: 400 });
  }
  const r = schema.safeParse(raw);
  if (!r.success) {
    return NextResponse.json(
      { error: "invalid-input", issues: r.error.issues.slice(0, 5).map((i) => ({ path: i.path.join("."), message: i.message })) },
      { status: 400 },
    );
  }
  return r.data;
}
