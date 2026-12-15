-- DanBuddy: private Realtime channels
--
-- Before this migration every Realtime channel was public, so anyone who saw a roomId in the
-- public "lobby" channel could join "room:<id>" and read the chat, photos and WebRTC signalling.
-- After it:
--   * every user signs in anonymously (auth.uid() is their id)
--   * "lobby"        : any signed-in user can join (presence + nothing else of value)
--   * "user:<uid>"   : only <uid> can listen; any signed-in user can send (invites)
--   * "room:<id>"    : only the two people in public.rooms for <id> can listen or send
-- Run it in the Supabase SQL editor (or `supabase db push`). It is safe to run twice.

-- 1. Who is in which room ------------------------------------------------------------
create table if not exists public.rooms (
  id         text primary key check (char_length(id) between 8 and 64 and id ~ '^[A-Za-z0-9-]+$'),
  host       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  guest      uuid not null references auth.users (id) on delete cascade,
  mode       text not null default 'direct' check (mode in ('direct', 'random')),
  created_at timestamptz not null default now(),
  check (host <> guest)
);

create index if not exists rooms_host_idx  on public.rooms (host);
create index if not exists rooms_guest_idx on public.rooms (guest);

alter table public.rooms enable row level security;

revoke all on public.rooms from anon, authenticated;
grant select, insert, delete on public.rooms to authenticated;

-- The person who invites creates the room and must name themselves as host.
drop policy if exists "rooms: host creates" on public.rooms;
create policy "rooms: host creates" on public.rooms
  for insert to authenticated
  with check (host = (select auth.uid()));

-- Only the two participants can see the room (the invitee reads it to check who invited them).
drop policy if exists "rooms: participants read" on public.rooms;
create policy "rooms: participants read" on public.rooms
  for select to authenticated
  using ((select auth.uid()) in (host, guest));

-- The host can withdraw a room (e.g. a cancelled invite). Nobody can change who is in a room.
drop policy if exists "rooms: host deletes" on public.rooms;
create policy "rooms: host deletes" on public.rooms
  for delete to authenticated
  using (host = (select auth.uid()));

-- Helper used by the Realtime policies. security definer so it can read rooms without
-- recursing into its RLS; it only answers "is the current user in this room?".
create or replace function public.is_room_member(room_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.rooms r
    where r.id = room_id and (select auth.uid()) in (r.host, r.guest)
  );
$$;

revoke all on function public.is_room_member(text) from public, anon;
grant execute on function public.is_room_member(text) to authenticated;

-- 2. Realtime authorization (private channels) ----------------------------------------
-- Realtime checks these when a client joins a private channel.
-- SELECT = may receive broadcast / presence, INSERT = may send broadcast / track presence.

drop policy if exists "rt: read lobby, own inbox, own rooms" on realtime.messages;
create policy "rt: read lobby, own inbox, own rooms" on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and (
      (select realtime.topic()) = 'lobby'
      or (select realtime.topic()) = 'user:' || (select auth.uid())::text
      or (
        (select realtime.topic()) like 'room:%'
        and public.is_room_member(substr((select realtime.topic()), 6))
      )
    )
  );

drop policy if exists "rt: write lobby, inboxes, own rooms" on realtime.messages;
create policy "rt: write lobby, inboxes, own rooms" on realtime.messages
  for insert to authenticated
  with check (
    realtime.messages.extension in ('broadcast', 'presence')
    and (
      (select realtime.topic()) = 'lobby'
      -- anyone signed in may drop an invite in someone's inbox; the receiver checks it
      -- against public.rooms before trusting it, so the sender cannot be faked
      or ((select realtime.topic()) like 'user:%' and realtime.messages.extension = 'broadcast')
      or (
        (select realtime.topic()) like 'room:%'
        and public.is_room_member(substr((select realtime.topic()), 6))
      )
    )
  );
