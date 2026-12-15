"use client";
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Handler = (payload: any) => void;

/**
 * A small realtime channel: broadcast events + presence.
 * With Supabase env vars set, it runs over Supabase Realtime (works across devices).
 * Without them it falls back to a BroadcastChannel "demo mode" that connects tabs
 * of the same browser, so the app can be tried with no backend at all.
 */
export interface RTChannel {
  on(event: string, cb: Handler): void;
  onPresence(cb: (states: any[]) => void): void;
  subscribe(): Promise<void>;
  send(event: string, payload: any): void;
  track(state: any): void;
  close(): void;
}

let supabase: SupabaseClient | null | undefined;
export function getSupabase() {
  if (supabase !== undefined) return supabase;
  if (typeof window === "undefined") return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  supabase =
    url && key
      ? createClient(url, key, {
          // One anonymous user per browser tab (sessionStorage), the same as the old per-tab id,
          // so two tabs of one browser can still chat with each other. Survives a refresh.
          auth: { persistSession: true, autoRefreshToken: true, storage: window.sessionStorage, storageKey: "danbuddy.auth" },
        })
      : null;
  return supabase;
}

export function isDemoMode() {
  return !getSupabase();
}

let authPromise: Promise<string | null> | null = null;
/**
 * Signs this tab in anonymously (once) and returns auth.uid(). That uid is the user's id everywhere:
 * presence, invites, room membership and the API. Returns null in demo mode (no Supabase).
 */
export function ensureAuth(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return Promise.resolve(null);
  if (!authPromise) {
    authPromise = (async () => {
      const { data } = await sb.auth.getSession();
      let uid = data.session?.user?.id;
      if (!uid) {
        const { data: signed, error } = await sb.auth.signInAnonymously();
        if (error || !signed.user) throw error ?? new Error("anonymous sign-in failed");
        uid = signed.user.id;
      }
      // profile.ts reads this as the user's id (getSessionId)
      sessionStorage.setItem("danbuddy.sessionId", uid);
      return uid;
    })().catch((e) => {
      authPromise = null;
      throw e;
    });
  }
  return authPromise;
}

/** Headers for our own API routes: the Supabase access token proves who is calling. */
export async function authHeaders(): Promise<Record<string, string>> {
  const sb = getSupabase();
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (!sb) return h;
  await ensureAuth();
  const { data } = await sb.auth.getSession();
  if (data.session?.access_token) h.Authorization = `Bearer ${data.session.access_token}`;
  return h;
}

/** fetch() to our API with the access token attached. */
export async function apiFetch(path: string, init: RequestInit = {}) {
  return fetch(path, { ...init, headers: { ...(await authHeaders()), ...(init.headers as Record<string, string> | undefined) } });
}

/** Creates the room row (I am the host). Only the two people in it can join "room:<id>". */
export async function createRoom(roomId: string, guest: string, mode: "direct" | "random"): Promise<boolean> {
  const sb = getSupabase();
  if (!sb) return true;
  const host = await ensureAuth();
  const { error } = await sb.from("rooms").insert({ id: roomId, host, guest, mode });
  if (error) console.error("[rooms] insert", error.message);
  return !error;
}

/** The room's two members, or null if it does not exist or I am not in it (RLS). */
export async function getRoom(roomId: string): Promise<{ host: string; guest: string } | null> {
  const sb = getSupabase();
  if (!sb) return null;
  await ensureAuth();
  const { data, error } = await sb.from("rooms").select("host, guest").eq("id", roomId).maybeSingle();
  if (error) console.error("[rooms] select", error.message);
  return data ?? null;
}

export async function deleteRoom(roomId: string) {
  const sb = getSupabase();
  if (!sb) return;
  await sb.from("rooms").delete().eq("id", roomId);
}

/**
 * Sends one event to another user's private inbox channel "user:<uid>" without joining it
 * (only the owner may listen there). Used for invites and their answers.
 */
export async function sendTo(uid: string, event: string, payload: any): Promise<boolean> {
  const sb = getSupabase();
  if (!sb) {
    const bc = new BroadcastChannel(`danbuddy:user:${uid}`);
    bc.postMessage({ kind: "event", event, payload, key: "inbox" });
    bc.close();
    return true;
  }
  await ensureAuth();
  await sb.realtime.setAuth();
  const ch = sb.channel(`user:${uid}`, { config: { private: true } });
  try {
    await ch.httpSend(event, payload);
    return true;
  } catch (e) {
    console.error("[realtime] send to inbox", e);
    return false;
  } finally {
    sb.removeChannel(ch);
  }
}

export function openChannel(name: string, selfKey: string): RTChannel {
  const sb = getSupabase();
  return sb ? new SupabaseRT(sb, name, selfKey) : new LocalRT(name, selfKey);
}

class SupabaseRT implements RTChannel {
  private ch: RealtimeChannel;
  private ready = false;
  private pendingTrack: any = null;
  private presenceCb: ((s: any[]) => void) | null = null;

  constructor(private sb: SupabaseClient, name: string, selfKey: string) {
    this.ch = sb.channel(name, {
      // private: Realtime checks the RLS policies on realtime.messages (see supabase/migrations)
      config: { private: true, broadcast: { self: false }, presence: { key: selfKey } },
    });
  }
  on(event: string, cb: Handler) {
    this.ch.on("broadcast", { event }, ({ payload }) => cb(payload));
  }
  onPresence(cb: (states: any[]) => void) {
    this.presenceCb = cb;
    this.ch.on("presence", { event: "sync" }, () => {
      const state = this.ch.presenceState();
      const list = Object.values(state).map((arr: any) => arr[arr.length - 1]);
      this.presenceCb?.(list);
    });
  }
  async subscribe() {
    await ensureAuth();
    await this.sb.realtime.setAuth();
    return new Promise<void>((resolve) => {
      this.ch.subscribe((status, err) => {
        if (status === "CHANNEL_ERROR") console.error("[realtime]", err?.message ?? status);
        if (status === "SUBSCRIBED") {
          this.ready = true;
          if (this.pendingTrack) this.ch.track(this.pendingTrack);
          resolve();
        }
      });
    });
  }
  send(event: string, payload: any) {
    this.ch.send({ type: "broadcast", event, payload });
  }
  track(state: any) {
    this.pendingTrack = state;
    if (this.ready) this.ch.track(state);
  }
  close() {
    this.sb.removeChannel(this.ch);
  }
}

const HEARTBEAT_MS = 1500;
const STALE_MS = 5000;

class LocalRT implements RTChannel {
  private bc: BroadcastChannel;
  private handlers = new Map<string, Handler[]>();
  private presenceCb: ((s: any[]) => void) | null = null;
  private peers = new Map<string, { state: any; ts: number }>();
  private myState: any = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(name: string, private selfKey: string) {
    this.bc = new BroadcastChannel(`danbuddy:${name}`);
    this.bc.onmessage = (e) => this.receive(e.data);
  }
  private receive(msg: any) {
    if (!msg || msg.key === this.selfKey) return;
    if (msg.kind === "event") {
      for (const h of this.handlers.get(msg.event) ?? []) h(msg.payload);
    } else if (msg.kind === "presence") {
      const isNew = !this.peers.has(msg.key);
      this.peers.set(msg.key, { state: msg.state, ts: Date.now() });
      if (isNew && this.myState) this.post({ kind: "presence", state: this.myState });
      this.emitPresence();
    } else if (msg.kind === "leave") {
      if (this.peers.delete(msg.key)) this.emitPresence();
    }
  }
  private post(msg: any) {
    this.bc.postMessage({ ...msg, key: this.selfKey });
  }
  private emitPresence() {
    const list = [...this.peers.values()].map((p) => p.state);
    if (this.myState) list.push(this.myState);
    this.presenceCb?.(list);
  }
  on(event: string, cb: Handler) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), cb]);
  }
  onPresence(cb: (states: any[]) => void) {
    this.presenceCb = cb;
  }
  async subscribe() {
    this.timer = setInterval(() => {
      if (this.myState) this.post({ kind: "presence", state: this.myState });
      let changed = false;
      for (const [k, p] of this.peers) {
        if (Date.now() - p.ts > STALE_MS) {
          this.peers.delete(k);
          changed = true;
        }
      }
      if (changed) this.emitPresence();
    }, HEARTBEAT_MS);
  }
  send(event: string, payload: any) {
    this.post({ kind: "event", event, payload });
  }
  track(state: any) {
    this.myState = state;
    this.post({ kind: "presence", state });
    this.emitPresence();
  }
  close() {
    if (this.timer) clearInterval(this.timer);
    this.post({ kind: "leave" });
    this.bc.close();
  }
}
