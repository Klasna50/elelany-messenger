-- =====================================================================
-- Elelany Messenger — full database schema
-- Run this ONCE in the Supabase SQL Editor (Dashboard -> SQL Editor).
-- Safe to re-run: uses IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY guards.
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  title text,
  type text not null default 'direct',           -- 'direct' | 'group'
  is_public boolean not null default false,
  direct_key text unique,                          -- sorted "userA:userB" for direct chats
  avatar_url text,
  owner_id uuid references auth.users (id) on delete set null,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  body_text text not null default '',
  body_html text not null default '',
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  seen_at timestamptz
);

create table if not exists public.reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  unique (message_id, user_id)                     -- one reaction per user per message
);

create table if not exists public.message_reads (
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  caller_id uuid not null references auth.users (id) on delete cascade,
  mode text not null default 'voice',              -- 'voice' | 'video'
  status text not null default 'ringing',
  created_at timestamptz not null default now(),
  ended_at timestamptz
);

create table if not exists public.call_signals (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.calls (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  recipient_id uuid references auth.users (id) on delete cascade,
  type text not null,
  payload jsonb,
  created_at timestamptz not null default now()
);

-- Helpful indexes
create index if not exists idx_members_user on public.conversation_members (user_id);
create index if not exists idx_members_conversation on public.conversation_members (conversation_id);
create index if not exists idx_messages_conversation_created on public.messages (conversation_id, created_at);
create index if not exists idx_messages_sender on public.messages (sender_id);
create index if not exists idx_reactions_message on public.reactions (message_id);
create index if not exists idx_message_reads_user on public.message_reads (user_id);
create index if not exists idx_call_signals_recipient on public.call_signals (recipient_id, created_at);
create index if not exists idx_call_signals_call on public.call_signals (call_id);

-- ---------------------------------------------------------------------
-- 2. SECURITY-DEFINER HELPERS (bypass RLS to prevent recursive policies)
-- ---------------------------------------------------------------------

-- Drop any pre-existing versions first. CASCADE removes RLS policies that
-- depend on these helpers; section 5 below recreates every policy, so the
-- final state is complete. (Postgres cannot rename params or change the
-- return type of a function via CREATE OR REPLACE.)
drop function if exists public.conversation_member_since(uuid, uuid) cascade;
drop function if exists public.is_conversation_member(uuid, uuid) cascade;
drop function if exists public.is_conversation_creator(uuid, uuid) cascade;
drop function if exists public.is_conversation_owner(uuid, uuid) cascade;

create or replace function public.conversation_member_since(conv_id uuid, uid uuid)
returns timestamptz
language sql
security definer
set search_path = public
stable
as $$
  select m.created_at
  from public.conversation_members m
  where m.conversation_id = conv_id and m.user_id = uid;
$$;

create or replace function public.is_conversation_member(conv_id uuid, uid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.conversation_members m
    where m.conversation_id = conv_id and m.user_id = uid
  );
$$;

create or replace function public.is_conversation_creator(conv_id uuid, uid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.conversations c
    where c.id = conv_id and (c.created_by = uid or c.owner_id = uid)
  );
$$;

create or replace function public.is_conversation_owner(conv_id uuid, uid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.conversations c
    where c.id = conv_id and c.owner_id = uid
  );
$$;

-- ---------------------------------------------------------------------
-- 3. AUTO-CREATE PROFILE ON SIGN-UP
-- ---------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1), 'User')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 4. RPC FUNCTIONS CALLED BY THE APP
-- ---------------------------------------------------------------------

-- Unread counts per conversation for the current user.
create or replace function public.get_unread_conversation_counts()
returns table (conversation_id uuid, unread_count bigint)
language sql
security definer
set search_path = public
stable
as $$
  select m.conversation_id, count(*)::bigint as unread_count
  from public.messages m
  join public.conversation_members cm
    on cm.conversation_id = m.conversation_id and cm.user_id = auth.uid()
  where m.sender_id <> auth.uid()
    and m.created_at >= cm.created_at          -- only since this person joined
    and not exists (
      select 1 from public.message_reads r
      where r.message_id = m.id and r.user_id = auth.uid()
    )
  group by m.conversation_id;
$$;


-- Mark every incoming message in a conversation as seen by the current user.
create or replace function public.mark_conversation_seen(target_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_joined_at timestamptz;
begin
  v_joined_at := public.conversation_member_since(target_conversation_id, auth.uid());

  if v_joined_at is null then
    return;
  end if;

  insert into public.message_reads (message_id, user_id)
  select m.id, auth.uid()
  from public.messages m
  where m.conversation_id = target_conversation_id
    and m.sender_id <> auth.uid()
    and m.created_at >= v_joined_at
  on conflict (message_id, user_id) do nothing;

  update public.messages m
  set seen_at = now()
  where m.conversation_id = target_conversation_id
    and m.sender_id <> auth.uid()
    and m.created_at >= v_joined_at
    and m.seen_at is null;
end;
$$;


-- Per-message seen summaries for the current user's own messages (group read receipts).
create or replace function public.get_message_seen_summaries(target_conversation_id uuid)
returns table (
  message_id uuid,
  seen_count bigint,
  total_other_members bigint,
  seen_names text[]
)
language sql
security definer
set search_path = public
stable
as $$
  select
    m.id as message_id,
    count(distinct r.user_id)::bigint as seen_count,
    (
      select count(*)::bigint
      from public.conversation_members cm
      where cm.conversation_id = target_conversation_id
        and cm.user_id <> auth.uid()
        and cm.created_at <= m.created_at
    ) as total_other_members,
    coalesce(
      array_agg(distinct p.display_name) filter (where p.display_name is not null),
      array[]::text[]
    ) as seen_names
  from public.messages m
  left join public.message_reads r
    on r.message_id = m.id and r.user_id <> auth.uid()
  left join public.profiles p on p.id = r.user_id
  where m.conversation_id = target_conversation_id
    and m.sender_id = auth.uid()
  group by m.id, m.created_at;
$$;


-- ---------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------

alter table public.profiles              enable row level security;
alter table public.conversations         enable row level security;
alter table public.conversation_members  enable row level security;
alter table public.messages              enable row level security;
alter table public.reactions             enable row level security;
alter table public.message_reads         enable row level security;
alter table public.calls                 enable row level security;
alter table public.call_signals          enable row level security;

-- ---- profiles ----
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated using (true);

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
  for insert to authenticated with check (id = auth.uid());

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- ---- conversations ----
drop policy if exists conversations_select on public.conversations;
create policy conversations_select on public.conversations
  for select to authenticated
  using (created_by = auth.uid() or public.is_conversation_member(id, auth.uid()));

drop policy if exists conversations_update on public.conversations;
create policy conversations_update on public.conversations
  for update to authenticated
  using (public.is_conversation_member(id, auth.uid()))
  with check (public.is_conversation_member(id, auth.uid()));

drop policy if exists conversations_delete on public.conversations;
create policy conversations_delete on public.conversations
  for delete to authenticated
  using (owner_id = auth.uid() or created_by = auth.uid());

-- ---- conversation_members ----
drop policy if exists members_select on public.conversation_members;
create policy members_select on public.conversation_members
  for select to authenticated
  using (public.is_conversation_member(conversation_id, auth.uid()));

drop policy if exists members_delete on public.conversation_members;
create policy members_delete on public.conversation_members
  for delete to authenticated
  using (
    user_id = auth.uid()
    or public.is_conversation_owner(conversation_id, auth.uid())
  );

-- ---- messages ----
drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages
  for select to authenticated
  using (
    -- Only what was said after this person joined. NULL for a non-member,
    -- so this enforces membership on its own.
    created_at >= public.conversation_member_since(conversation_id, auth.uid())
  );

drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and public.is_conversation_member(conversation_id, auth.uid())
  );

drop policy if exists messages_delete on public.messages;
create policy messages_delete on public.messages
  for delete to authenticated
  using (
    sender_id = auth.uid()
    or public.is_conversation_owner(conversation_id, auth.uid())
  );

-- ---- reactions ----
drop policy if exists reactions_select on public.reactions;
create policy reactions_select on public.reactions
  for select to authenticated
  using (
    exists (
      select 1 from public.messages m
      where m.id = reactions.message_id
        and public.is_conversation_member(m.conversation_id, auth.uid())
    )
  );

drop policy if exists reactions_insert on public.reactions;
create policy reactions_insert on public.reactions
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.messages m
      where m.id = reactions.message_id
        and public.is_conversation_member(m.conversation_id, auth.uid())
    )
  );

drop policy if exists reactions_delete on public.reactions;
create policy reactions_delete on public.reactions
  for delete to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.messages m
      where m.id = reactions.message_id
        and (m.sender_id = auth.uid() or public.is_conversation_owner(m.conversation_id, auth.uid()))
    )
  );

-- ---- message_reads ----
drop policy if exists reads_select on public.message_reads;
create policy reads_select on public.message_reads
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.messages m
      where m.id = message_reads.message_id
        and public.is_conversation_member(m.conversation_id, auth.uid())
    )
  );

drop policy if exists reads_insert on public.message_reads;
create policy reads_insert on public.message_reads
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists reads_delete on public.message_reads;
create policy reads_delete on public.message_reads
  for delete to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.messages m
      where m.id = message_reads.message_id
        and (m.sender_id = auth.uid() or public.is_conversation_owner(m.conversation_id, auth.uid()))
    )
  );

-- ---- calls ----
drop policy if exists calls_select on public.calls;
create policy calls_select on public.calls
  for select to authenticated
  using (public.is_conversation_member(conversation_id, auth.uid()));

drop policy if exists calls_insert on public.calls;
create policy calls_insert on public.calls
  for insert to authenticated
  with check (
    caller_id = auth.uid()
    and public.is_conversation_member(conversation_id, auth.uid())
  );

drop policy if exists calls_update on public.calls;
create policy calls_update on public.calls
  for update to authenticated
  using (public.is_conversation_member(conversation_id, auth.uid()))
  with check (public.is_conversation_member(conversation_id, auth.uid()));

-- ---- call_signals ----
drop policy if exists signals_select on public.call_signals;
create policy signals_select on public.call_signals
  for select to authenticated
  using (
    sender_id = auth.uid()
    or recipient_id = auth.uid()
    or public.is_conversation_member(conversation_id, auth.uid())
  );

drop policy if exists signals_insert on public.call_signals;
create policy signals_insert on public.call_signals
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and public.is_conversation_member(conversation_id, auth.uid())
  );

-- ---------------------------------------------------------------------
-- 6. REALTIME
-- ---------------------------------------------------------------------

do $$
begin
  begin
    alter publication supabase_realtime add table public.messages;
  exception when duplicate_object then null; end;
  begin
    alter publication supabase_realtime add table public.reactions;
  exception when duplicate_object then null; end;
  begin
    alter publication supabase_realtime add table public.message_reads;
  exception when duplicate_object then null; end;
  begin
    alter publication supabase_realtime add table public.conversation_members;
  exception when duplicate_object then null; end;
  begin
    alter publication supabase_realtime add table public.call_signals;
  exception when duplicate_object then null; end;
end $$;

-- Include full row data in the replication stream so realtime delivers
-- complete payloads (needed for reliable edit/delete events and RLS checks).
alter table public.messages replica identity full;
alter table public.reactions replica identity full;
alter table public.message_reads replica identity full;

-- ---------------------------------------------------------------------
-- 7. STORAGE BUCKETS + POLICIES
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('chat-uploads', 'chat-uploads', true)
on conflict (id) do nothing;

-- File access rules are in section 9.

-- ---------------------------------------------------------------------
-- 8. CONTACT REQUESTS
-- ---------------------------------------------------------------------
-- Adding someone sends them a request; they accept or ignore. Kept here so
-- this file alone provisions a complete backend.

-- ---------------------------------------------------------------------
-- 8a. Table
-- ---------------------------------------------------------------------

create table if not exists public.contact_requests (
  id uuid primary key default gen_random_uuid(),
  -- Point at profiles (not auth.users) so the app can embed the sender's
  -- name and avatar in one query.
  requester_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint contact_requests_not_self check (requester_id <> recipient_id),
  constraint contact_requests_status check (status in ('pending', 'accepted', 'ignored'))
);

-- One live request per direction; a re-send reuses the row.
create unique index if not exists idx_contact_requests_pair
  on public.contact_requests (requester_id, recipient_id);

create index if not exists idx_contact_requests_recipient
  on public.contact_requests (recipient_id, status);


-- ---------------------------------------------------------------------
-- 8b. Row level security
-- ---------------------------------------------------------------------

alter table public.contact_requests enable row level security;

-- You can read only requests you sent or received. Writes go through the
-- functions below, which validate before touching anything.
drop policy if exists contact_requests_select on public.contact_requests;
create policy contact_requests_select on public.contact_requests
  for select to authenticated
  using (requester_id = auth.uid() or recipient_id = auth.uid());


-- ---------------------------------------------------------------------
-- 8c. Send a request, addressed by email
-- ---------------------------------------------------------------------
-- security definer because it must look inside auth.users to resolve the
-- email. It returns ONLY a status plus the matched person's display name --
-- never an email, and never a list -- so this cannot be used to enumerate
-- accounts. An exact, full-email match is required.

create or replace function public.send_contact_request(target_email text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  target_id uuid;
  target_name text;
  existing public.contact_requests%rowtype;
begin
  if me is null then
    return jsonb_build_object('status', 'unauthenticated');
  end if;

  if target_email is null or btrim(target_email) = '' then
    return jsonb_build_object('status', 'invalid_email');
  end if;

  select u.id into target_id
  from auth.users u
  where lower(u.email) = lower(btrim(target_email))
  limit 1;

  if target_id is null then
    return jsonb_build_object('status', 'no_account');
  end if;

  if target_id = me then
    return jsonb_build_object('status', 'self');
  end if;

  select p.display_name into target_name from public.profiles p where p.id = target_id;

  -- Already talking? Then there is nothing to request.
  if exists (
    select 1
    from public.conversation_members mine
    join public.conversation_members theirs on theirs.conversation_id = mine.conversation_id
    join public.conversations c on c.id = mine.conversation_id
    where mine.user_id = me and theirs.user_id = target_id and c.type = 'direct'
  ) then
    return jsonb_build_object('status', 'already_contacts', 'display_name', target_name);
  end if;

  -- They already asked you: tell the caller to answer that instead.
  select * into existing
  from public.contact_requests
  where requester_id = target_id and recipient_id = me and status = 'pending';

  if found then
    return jsonb_build_object('status', 'incoming_pending', 'display_name', target_name);
  end if;

  -- Reuse our own earlier row if there is one (covers a previous ignore).
  select * into existing
  from public.contact_requests
  where requester_id = me and recipient_id = target_id;

  if found then
    if existing.status = 'pending' then
      return jsonb_build_object('status', 'already_sent', 'display_name', target_name);
    end if;

    update public.contact_requests
    set status = 'pending', created_at = now(), responded_at = null
    where id = existing.id;

    return jsonb_build_object('status', 'sent', 'display_name', target_name);
  end if;

  insert into public.contact_requests (requester_id, recipient_id)
  values (me, target_id);

  return jsonb_build_object('status', 'sent', 'display_name', target_name);
end;
$$;


-- ---------------------------------------------------------------------
-- 8d. Accept or ignore a request
-- ---------------------------------------------------------------------
-- On accept this also creates the private chat and adds both people, so the
-- conversation exists the moment the request is answered.

create or replace function public.respond_to_contact_request(request_id uuid, accept boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_req public.contact_requests%rowtype;
  v_pair_key text;
  v_conversation_id uuid;
  v_requester_name text;
begin
  if v_me is null then
    return jsonb_build_object('status', 'unauthenticated');
  end if;

  select * into v_req from public.contact_requests where id = request_id;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if v_req.recipient_id <> v_me then
    return jsonb_build_object('status', 'not_yours');
  end if;

  if v_req.status <> 'pending' then
    return jsonb_build_object('status', 'already_answered');
  end if;

  if not accept then
    update public.contact_requests
    set status = 'ignored', responded_at = now()
    where id = v_req.id;

    return jsonb_build_object('status', 'ignored');
  end if;

  -- Byte-order sort, so this matches the app's [a, b].sort().join(":").
  select string_agg(v, ':' order by v collate "C")
  into v_pair_key
  from unnest(array[v_req.requester_id::text, v_me::text]) as t(v);

  select c.id into v_conversation_id
  from public.conversations c
  where c.direct_key = v_pair_key;

  if v_conversation_id is null then
    select p.display_name into v_requester_name
    from public.profiles p
    where p.id = v_req.requester_id;

    insert into public.conversations (title, type, is_public, direct_key, owner_id, created_by)
    values (coalesce(v_requester_name, 'Direct chat'), 'direct', false, v_pair_key, v_me, v_me)
    returning id into v_conversation_id;
  end if;

  insert into public.conversation_members (conversation_id, user_id)
  values (v_conversation_id, v_me), (v_conversation_id, v_req.requester_id)
  on conflict (conversation_id, user_id) do nothing;

  update public.contact_requests
  set status = 'accepted', responded_at = now()
  where id = v_req.id;

  return jsonb_build_object('status', 'accepted', 'conversation_id', v_conversation_id);
end;
$$;


-- ---------------------------------------------------------------------
-- 8e. Permissions + realtime
-- ---------------------------------------------------------------------

grant execute on function public.send_contact_request(text) to authenticated;
grant execute on function public.respond_to_contact_request(uuid, boolean) to authenticated;

-- Delivers the request to the recipient's open app without a refresh.
alter table public.contact_requests replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.contact_requests;
exception
  when duplicate_object then null;
end;
$$;


-- ---------------------------------------------------------------------
-- 9. WHO MAY ADD PEOPLE, CHANGE CHATS AND TOUCH FILES
-- ---------------------------------------------------------------------
-- Last, because it needs contact_requests from section 8. Permissive rules
-- add up, so never add a looser INSERT, UPDATE or file SELECT rule elsewhere.

-- 9.1 Who may be added to a chat ---------------------------------------------
-- Before: any account could add itself to any chat, or add anyone to a chat.
-- Now: only someone in the chat (or who made it) may add people, and only
-- people they already share a chat or an accepted contact request with.
create or replace function public.can_add_conversation_member(conv_id uuid, new_user uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.conversations c
    where c.id = conv_id
      and case
        when new_user = auth.uid() then
          -- Yourself: only into a chat you own. created_by counts only while
          -- the chat has no other owner, so a removed creator cannot return.
          -- Already being a member is fine: re-opening a chat re-saves the row.
          coalesce(c.owner_id, c.created_by) = auth.uid()
          or exists (
            select 1 from public.conversation_members m
            where m.conversation_id = c.id and m.user_id = auth.uid()
          )
        else
          (
            coalesce(c.owner_id, c.created_by) = auth.uid()
            or exists (
              select 1 from public.conversation_members m
              where m.conversation_id = c.id and m.user_id = auth.uid()
            )
          )
          and (
            exists (
              select 1
              from public.conversation_members mine
              join public.conversation_members theirs
                on theirs.conversation_id = mine.conversation_id
              where mine.user_id = auth.uid() and theirs.user_id = new_user
            )
            or exists (
              select 1 from public.contact_requests r
              where r.status = 'accepted'
                and ((r.requester_id = auth.uid() and r.recipient_id = new_user)
                  or (r.requester_id = new_user and r.recipient_id = auth.uid()))
            )
          )
      end
      -- A one-to-one chat only ever holds its two people.
      and (
        c.type = 'group'
        or new_user::text = any (string_to_array(c.direct_key, ':'))
      )
  );
$$;

revoke all on function public.can_add_conversation_member(uuid, uuid) from public, anon;
grant execute on function public.can_add_conversation_member(uuid, uuid) to authenticated;

drop policy if exists members_insert on public.conversation_members;
create policy members_insert on public.conversation_members
  for insert to authenticated
  with check (public.can_add_conversation_member(conversation_id, user_id));

-- An older rule let people edit their own membership row, which was enough to
-- move themselves into another chat. The app still needs it for re-opening a
-- chat, so it stays, but only for chats you are already in.
create or replace function public.already_in_conversation(conv_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.conversation_members m
    where m.conversation_id = conv_id and m.user_id = auth.uid()
  );
$$;

revoke all on function public.already_in_conversation(uuid) from public, anon;
grant execute on function public.already_in_conversation(uuid) to authenticated;

drop policy if exists conversation_members_update_own on public.conversation_members;
create policy conversation_members_update_own on public.conversation_members
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.already_in_conversation(conversation_id));

revoke update on public.conversation_members from anon, authenticated;
grant update (conversation_id, user_id) on public.conversation_members to authenticated;

-- 9.2 Making and changing chats -----------------------------------------------
-- You can only make a one-to-one chat that you are part of.
drop policy if exists conversations_insert_authenticated on public.conversations; -- older duplicate
drop policy if exists conversations_insert on public.conversations;
create policy conversations_insert on public.conversations
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and (owner_id is null or owner_id = auth.uid())
    and (
      (type = 'group' and direct_key is null)
      or (type = 'direct' and auth.uid()::text = any (string_to_array(direct_key, ':')))
    )
  );

-- Members may rename a chat or change its picture, but not make themselves
-- its owner. These two columns are the only ones the app changes.
revoke update on public.conversations from anon, authenticated;
grant update (title, avatar_url) on public.conversations to authenticated;

-- 9.3 Messages ----------------------------------------------------------------
-- Editing a message can no longer move it into a chat you are not in.
drop policy if exists messages_update_own_within_2_hours on public.messages; -- older duplicate
drop policy if exists messages_update on public.messages;
create policy messages_update on public.messages
  for update to authenticated
  using (sender_id = auth.uid())
  with check (
    sender_id = auth.uid()
    and public.is_conversation_member(conversation_id, auth.uid())
  );

-- 9.4 Files -------------------------------------------------------------------
-- File links already in chats keep working: both buckets stay public, and a
-- public link does not use these rules. What stops is LISTING everyone's files
-- and overwriting other people's.
-- Chat files are stored as <chat id>/<user id>/<file>.
drop policy if exists "Anyone can read chat files" on storage.objects;                -- older duplicate
drop policy if exists "Authenticated users can upload chat files" on storage.objects; -- older duplicate
drop policy if exists "Uploaders can update own chat files" on storage.objects;       -- not used by the app
drop policy if exists "public read chat-uploads" on storage.objects;
drop policy if exists "own read chat-uploads" on storage.objects;
create policy "own read chat-uploads" on storage.objects
  for select to authenticated
  using (bucket_id = 'chat-uploads' and split_part(name, '/', 2) = auth.uid()::text);

drop policy if exists "auth write chat-uploads" on storage.objects;
create policy "auth write chat-uploads" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'chat-uploads'
    and split_part(name, '/', 2) = auth.uid()::text
    and exists (
      select 1 from public.conversation_members m
      where m.user_id = auth.uid() and m.conversation_id::text = split_part(name, '/', 1)
    )
  );

drop policy if exists "auth update chat-uploads" on storage.objects;

-- Profile and group pictures are stored as <user id>/...
drop policy if exists avatars_public_select on storage.objects; -- older duplicate
drop policy if exists "public read avatars" on storage.objects;
drop policy if exists "own read avatars" on storage.objects;
create policy "own read avatars" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text);

drop policy if exists "auth write avatars" on storage.objects;
create policy "auth write avatars" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text);

drop policy if exists "auth update avatars" on storage.objects;
create policy "auth update avatars" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text)
  with check (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text);


-- ---------------------------------------------------------------------
-- 9b. CONTACT INFO that people choose to show (same as contact-details.sql)
-- ---------------------------------------------------------------------

create table if not exists public.contact_details (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  about text not null default '' check (char_length(about) <= 200),
  phone text not null default '' check (char_length(phone) <= 40),
  email text not null default '' check (char_length(email) <= 254),
  updated_at timestamptz not null default now()
);

-- True when the signed-in person shares a chat or a group with the other one.
create or replace function public.shares_conversation_with(other_user uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.conversation_members mine
    join public.conversation_members theirs on theirs.conversation_id = mine.conversation_id
    where mine.user_id = auth.uid() and theirs.user_id = other_user
  );
$$;

revoke all on function public.shares_conversation_with(uuid) from public, anon;
grant execute on function public.shares_conversation_with(uuid) to authenticated;

alter table public.contact_details enable row level security;
revoke all on public.contact_details from anon, authenticated;
grant select, insert, update, delete on public.contact_details to authenticated;

drop policy if exists contact_details_select on public.contact_details;
create policy contact_details_select on public.contact_details
  for select to authenticated
  using (user_id = auth.uid() or public.shares_conversation_with(user_id));

drop policy if exists contact_details_insert on public.contact_details;
create policy contact_details_insert on public.contact_details
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists contact_details_update on public.contact_details;
create policy contact_details_update on public.contact_details
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists contact_details_delete on public.contact_details;
create policy contact_details_delete on public.contact_details
  for delete to authenticated using (user_id = auth.uid());


-- ---------------------------------------------------------------------
-- 9c. CHATS MARKED AS UNREAD (same as unread-marks.sql)
-- ---------------------------------------------------------------------

create table if not exists public.chat_unread_marks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  unread boolean not null,
  primary key (user_id, conversation_id)
);

alter table public.chat_unread_marks enable row level security;
revoke all on public.chat_unread_marks from public, anon, authenticated;
-- No deleting: Realtime tells everybody about deleted rows, whoever they belong
-- to. A mark that is taken away stays as a row that says "false".
grant select, insert, update on public.chat_unread_marks to authenticated;

drop policy if exists chat_unread_marks_select on public.chat_unread_marks;
create policy chat_unread_marks_select on public.chat_unread_marks
  for select to authenticated using (user_id = auth.uid());

drop policy if exists chat_unread_marks_insert on public.chat_unread_marks;
create policy chat_unread_marks_insert on public.chat_unread_marks
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_conversation_member(conversation_id, auth.uid()));

drop policy if exists chat_unread_marks_update on public.chat_unread_marks;
create policy chat_unread_marks_update on public.chat_unread_marks
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- The person's other devices hear of a change at once.
do $$
begin
  alter publication supabase_realtime add table public.chat_unread_marks;
exception when duplicate_object then null;
end $$;


-- =====================================================================
-- 10. NOTIFICATIONS ON PHONES
-- The same as supabase/push-notifications.sql, which adds it to a database
-- that is already in use. Change both together.
--
-- How it works: a new message, reaction or call leaves a note in push_jobs and
-- sends the number of that note to the website (netlify/functions/push). The
-- website hands the number to take_push_job(), learns whom to tell, and tells
-- Apple or Google. The number cannot be guessed and is used up by asking, so
-- nobody else can read anything this way.
-- =====================================================================

-- Lets the database call the website. Supabase brings it along.
create extension if not exists pg_net with schema extensions;

-- 10.1 Tables -----------------------------------------------------------------
-- Nobody reads or writes them directly, only the functions below do.

create table if not exists public.push_devices (
  token text primary key,                       -- the address Apple or Google gave this phone
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('apns', 'fcm', 'web')),
  quiet_chats uuid[] not null default '{}',     -- muted or hidden on this phone
  blocked_people uuid[] not null default '{}',  -- blocked on this phone
  shown_chats uuid[] not null default '{}',     -- may have notifications on its screen
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);

create index if not exists idx_push_devices_user on public.push_devices (user_id);

create table if not exists public.push_jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null,                           -- 'message', 'reaction', 'read' or the type of a call signal
  item uuid not null,                           -- the message, the chat that was read, or the call
  person uuid not null,                         -- who did it
  people uuid[] not null,                       -- who may have to be told
  except_device text,                           -- the phone it was done on
  looks integer not null default 0,             -- how often the website has asked before
  created_at timestamptz not null default now()
);

alter table public.push_devices enable row level security;
alter table public.push_jobs enable row level security;
revoke all on public.push_devices, public.push_jobs from public, anon, authenticated;

-- 10.2 What the app calls -----------------------------------------------------

-- "Tell this phone about my messages." Mute and block lists live on the phone,
-- so they come along.
create or replace function public.save_push_device(
  device_token text,
  device_kind text,
  quiet_chats uuid[] default '{}',
  blocked_people uuid[] default '{}'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
begin
  if v_me is null or coalesce(length(device_token), 0) not between 16 and 4096 then
    raise exception 'This device cannot be saved.';
  end if;

  -- Whoever signed in on this phone last is the one it belongs to.
  insert into public.push_devices as d (token, user_id, kind, quiet_chats, blocked_people)
  values (
    device_token,
    v_me,
    device_kind,
    coalesce(save_push_device.quiet_chats[1:2000], '{}'),
    coalesce(save_push_device.blocked_people[1:2000], '{}')
  )
  on conflict (token) do update
  set user_id = excluded.user_id,
      kind = excluded.kind,
      quiet_chats = excluded.quiet_chats,
      blocked_people = excluded.blocked_people,
      shown_chats = case when d.user_id = excluded.user_id then d.shown_chats else '{}' end,
      seen_at = now();

  -- Phones get a new address now and then. Twenty are plenty for one person.
  delete from public.push_devices
  where token in (
    select token from public.push_devices where user_id = v_me order by seen_at desc offset 20
  );
end;
$$;

-- "Stop telling this phone." Used when signing out, and by the website when
-- Apple or Google say that the phone is gone. Knowing the address is enough.
create or replace function public.forget_push_device(device_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_devices where token = device_token;
$$;

-- "Decline" on a ringing notification, while the app itself is closed. The
-- phone's address says who is declining.
create or replace function public.decline_call(target_call_id uuid, device_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid;
  v_call public.calls%rowtype;
begin
  select d.user_id into v_me from public.push_devices d where d.token = device_token;
  select c.* into v_call from public.calls c where c.id = target_call_id for update;

  if v_me is null or v_call.id is null or v_call.status <> 'ringing' or v_call.caller_id = v_me
    or not exists (
      select 1 from public.conversation_members m
      where m.conversation_id = v_call.conversation_id and m.user_id = v_me
    )
  then
    return;
  end if;

  perform set_config('elelany.device', device_token, true); -- for note_push_job()

  insert into public.call_signals (call_id, conversation_id, sender_id, recipient_id, type, payload)
  values (v_call.id, v_call.conversation_id, v_me, v_call.caller_id, 'call-declined', '{}');

  update public.calls set status = 'ended', ended_at = now() where id = v_call.id;
end;
$$;

-- 10.3 What the website asks --------------------------------------------------
-- Answers once with what happened and which phones to tell. "wait" means that
-- there is more to it: ask again in so many seconds.
create or replace function public.take_push_job(job_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.push_jobs%rowtype;
  v_message public.messages%rowtype;
  v_call public.calls%rowtype;
  v_chat public.conversations%rowtype;
  v_kind text;
  v_from uuid;
  v_emoji text;
  v_rings boolean;
  v_now uuid[];            -- people to tell at once
  v_later uuid[] := '{}';  -- people to look at again after v_wait seconds
  v_wait numeric;
  v_phones text[];
begin
  delete from public.push_jobs where created_at < now() - interval '1 hour';

  select * into v_job from public.push_jobs where id = job_id for update;
  if not found then
    return null;
  end if;

  v_kind := v_job.kind;
  v_from := v_job.person;
  v_now := v_job.people;

  if v_kind = 'read' then
    select * into v_chat from public.conversations where id = v_job.item;

  elsif v_kind = 'message' then
    select * into v_message from public.messages where id = v_job.item;
    select * into v_chat from public.conversations where id = v_message.conversation_id;

    -- Whoever has just read something in this chat sits in front of it, maybe at
    -- a computer. The phone stays quiet if this message is read there as well.
    if v_job.looks = 0 then
      select coalesce(array_agg(p), '{}') into v_later
      from unnest(v_job.people) as p
      where exists (
        select 1
        from (
          select m.id
          from public.messages m
          where m.conversation_id = v_chat.id and m.sender_id <> p and m.created_at <= v_message.created_at
          order by m.created_at desc
          limit 20
        ) recent
        join public.message_reads r on r.message_id = recent.id and r.user_id = p
        where r.read_at > now() - interval '2 minutes'
      );
      v_wait := 4;
    end if;

    select coalesce(array_agg(p), '{}') into v_now
    from unnest(v_job.people) as p
    where p <> all (v_later)
      and not exists (
        select 1 from public.message_reads r where r.message_id = v_message.id and r.user_id = p
      );

  elsif v_kind = 'reaction' then
    select * into v_message from public.messages where id = v_job.item;
    select * into v_chat from public.conversations where id = v_message.conversation_id;
    select r.emoji into v_emoji
    from public.reactions r
    where r.message_id = v_job.item and r.user_id = v_job.person;

    if v_emoji is null then
      v_now := '{}'; -- taken back already
    end if;

  else
    select * into v_call from public.calls where id = v_job.item;
    select * into v_chat from public.conversations where id = v_call.conversation_id;
    v_from := v_call.caller_id;

    v_rings := coalesce(v_call.status = 'ringing', false) and not exists (
      select 1 from public.call_signals s
      where s.call_id = v_call.id and s.type in ('call-accepted', 'call-declined', 'call-ended')
    );

    if v_kind = 'incoming-call' then
      -- Android rings until it is told that the call is over. An iPhone that is
      -- being used rings only for the few seconds that it shows the notification,
      -- and a silenced one trembles once. So iPhones are told again and again, each
      -- time after six rounds of the tune (build/make_ring.py).
      if not v_rings then
        v_now := '{}';
      elsif v_job.looks = 3 then
        -- Half of it. The website cannot go on for a whole minute.
        perform public.add_push_job('incoming-call', v_call.id, v_call.caller_id, v_job.people, 4);
      elsif v_job.looks < 8 then
        v_later := v_job.people;
        v_wait := 9.3;
        if v_job.looks = 4 then
          v_now := '{}'; -- told a moment ago
        end if;
      else
        -- The caller's app gives up after a minute. This is for when it cannot,
        -- because it was closed or lost its connection.
        v_now := '{}';
        update public.calls set status = 'ended', ended_at = now()
        where id = v_call.id and status = 'ringing'; -- or answered this very moment
        if found then
          insert into public.call_signals (call_id, conversation_id, sender_id, type, payload)
          values (v_call.id, v_call.conversation_id, v_call.caller_id, 'call-ended', '{"reason": "no-answer"}');
        end if;
      end if;
    elsif v_kind = 'call-ended' or exists (
      -- During another call the app declines by itself. That call was missed.
      select 1 from public.call_signals s
      where s.call_id = v_call.id and s.sender_id = v_job.person
        and s.type = 'call-declined' and s.payload ->> 'reason' = 'busy'
    ) then
      v_kind := 'missed-call';
    end if;
  end if;

  if v_later = '{}' then
    delete from public.push_jobs where id = v_job.id;
    v_wait := null;
  else
    update public.push_jobs set people = v_later, looks = looks + 1 where id = v_job.id;
  end if;

  select coalesce(array_agg(d.token), '{}') into v_phones
  from public.push_devices d
  where d.user_id = any (v_now)
    and v_chat.id is not null -- or it has been deleted since
    and d.token is distinct from v_job.except_device
    and case
      when v_kind = 'read' then v_chat.id = any (d.shown_chats)
      else
        -- A muted chat still rings. A blocked person never does.
        (v_call.id is not null or v_chat.id <> all (d.quiet_chats))
        and (v_chat.type = 'group' or v_from <> all (d.blocked_people))
        and (v_kind <> 'incoming-call' or v_job.looks = 0 or d.kind = 'apns')
    end;

  if v_kind in ('message', 'read') then
    update public.push_devices d
    set shown_chats = case v_kind
      when 'message' then array_append(d.shown_chats, v_chat.id)
      else array_remove(d.shown_chats, v_chat.id)
    end
    from (
      select token from public.push_devices
      where token = any (v_phones) and (v_chat.id = any (shown_chats)) = (v_kind = 'read')
      order by token
      for update
    ) changed
    where d.token = changed.token;
  end if;

  return jsonb_strip_nulls(jsonb_build_object(
    'wait', v_wait,
    'kind', v_kind,
    'chat', v_chat.id,
    'group', case when v_chat.type = 'group' then coalesce(v_chat.title, 'Group chat') end,
    'groupPicture', case when v_chat.type = 'group' then v_chat.avatar_url end,
    'from', (
      select jsonb_build_object('id', p.id, 'name', p.display_name, 'picture', p.avatar_url)
      from public.profiles p where p.id = v_from
    ),
    'message', v_message.id,
    'text', left(v_message.body_text, 2000),
    -- Pictures pasted into the text would make this very long.
    'html', left(regexp_replace(v_message.body_html, 'data:[^"'']*', '', 'g'), 20000),
    'emoji', v_emoji,
    'call', v_call.id,
    'video', case when v_call.mode = 'video' then true end,
    'at', floor(extract(epoch from coalesce(v_message.created_at, v_call.created_at)) * 1000),
    'devices', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'token', d.token,
        'kind', d.kind,
        -- The number on the app's icon, as the app counts it. Android counts by itself.
        'unread', case when d.kind <> 'fcm' then (
          select count(*)
          from public.conversation_members mine
          join public.conversations c on c.id = mine.conversation_id
          join public.messages m on m.conversation_id = mine.conversation_id
          where mine.user_id = d.user_id
            and mine.conversation_id <> all (d.quiet_chats)
            and m.sender_id <> d.user_id
            and m.created_at >= mine.created_at
            and (c.type = 'group' or m.sender_id <> all (d.blocked_people))
            and not exists (
              select 1 from public.message_reads r where r.message_id = m.id and r.user_id = d.user_id
            )
        ) + (
          select count(*) from public.contact_requests q
          where q.recipient_id = d.user_id and q.status = 'pending'
        ) end
      )), '[]')
      from public.push_devices d where d.token = any (v_phones)
    )
  ));
end;
$$;

-- 10.4 Noticing that something happened ---------------------------------------

-- Leaves the note and calls the website. The call goes out once the message is saved.
create or replace function public.add_push_job(
  job_kind text,
  job_item uuid,
  job_person uuid,
  job_people uuid[],
  job_looks integer default 0
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job uuid;
begin
  if job_people is null then
    return; -- nobody with a phone
  end if;

  insert into public.push_jobs (kind, item, person, people, looks, except_device)
  values (job_kind, job_item, job_person, job_people, job_looks, nullif(current_setting('elelany.device', true), ''))
  returning id into v_job;

  perform net.http_post(
    url := 'https://elelany-messenger.netlify.app/.netlify/functions/push',
    body := jsonb_build_object('job', v_job)
  );
end;
$$;

create or replace function public.note_news()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'messages' then
    perform public.add_push_job('message', new.id, new.sender_id, (
      select array_agg(distinct m.user_id)
      from public.conversation_members m
      join public.push_devices d on d.user_id = m.user_id
      where m.conversation_id = new.conversation_id and m.user_id <> new.sender_id
    ));

  elsif tg_table_name = 'reactions' then
    -- Only the writer of the message, and only while still in the chat.
    perform public.add_push_job('reaction', new.message_id, new.user_id, (
      select array_agg(distinct m.user_id)
      from public.messages t
      join public.conversation_members m on m.conversation_id = t.conversation_id and m.user_id = t.sender_id
      join public.push_devices d on d.user_id = m.user_id
      where t.id = new.message_id and m.user_id <> new.user_id
    ));

  else
    perform public.add_push_job(new.type, new.call_id, new.sender_id, (
      select array_agg(distinct m.user_id)
      from public.calls c
      join public.conversation_members m on m.conversation_id = c.conversation_id
      join public.push_devices d on d.user_id = m.user_id
      where c.id = new.call_id
        and case new.type
          when 'incoming-call' then
            c.caller_id = new.sender_id and m.user_id <> new.sender_id
            and (new.recipient_id is null or m.user_id = new.recipient_id)
          -- The caller gives up before anybody answers. Later on nothing rings any more.
          when 'call-ended' then
            c.caller_id = new.sender_id and m.user_id <> new.sender_id
            and not exists (
              select 1 from public.call_signals s
              where s.call_id = c.id and s.type in ('call-accepted', 'call-declined')
            )
          -- Answered or declined: the same person's other phones stop ringing.
          else c.caller_id <> new.sender_id and m.user_id = new.sender_id
        end
    ));
  end if;

  return null;
exception when others then
  -- Better no notification than a message that cannot be sent.
  raise warning 'No notification: %', sqlerrm;
  return null;
end;
$$;

-- What was read on the computer disappears from the phone.
create or replace function public.note_reading()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_read record;
begin
  for v_read in
    select distinct f.user_id, m.conversation_id
    from fresh f
    join public.push_devices d on d.user_id = f.user_id and d.shown_chats <> '{}'
    join public.messages m on m.id = f.message_id
    where m.conversation_id = any (d.shown_chats)
  loop
    perform public.add_push_job('read', v_read.conversation_id, v_read.user_id, array[v_read.user_id]);
  end loop;

  return null;
exception when others then
  raise warning 'No notification: %', sqlerrm;
  return null;
end;
$$;

drop trigger if exists tell_phones on public.messages;
create trigger tell_phones after insert on public.messages
  for each row execute function public.note_news();

drop trigger if exists tell_phones on public.reactions;
create trigger tell_phones after insert on public.reactions
  for each row execute function public.note_news();

drop trigger if exists tell_phones on public.call_signals;
create trigger tell_phones after insert on public.call_signals
  for each row when (new.type in ('incoming-call', 'call-ended', 'call-accepted', 'call-declined'))
  execute function public.note_news();

drop trigger if exists tell_phones on public.message_reads;
create trigger tell_phones after insert on public.message_reads
  referencing new table as fresh
  for each statement execute function public.note_reading();

-- 10.5 Who may call what ------------------------------------------------------
revoke all on function
  public.save_push_device(text, text, uuid[], uuid[]),
  public.forget_push_device(text),
  public.decline_call(uuid, text),
  public.take_push_job(uuid),
  public.add_push_job(text, uuid, uuid, uuid[], integer),
  public.note_news(),
  public.note_reading()
from public, anon, authenticated;

grant execute on function public.save_push_device(text, text, uuid[], uuid[]) to authenticated;
grant execute on function
  public.forget_push_device(text),
  public.decline_call(uuid, text),
  public.take_push_job(uuid)
to anon, authenticated;


-- =====================================================================
-- 11. TWO TICKS WHEN A MESSAGE HAS ARRIVED
-- The same as supabase/message-ticks.sql, which adds it to a database that is
-- already in use. Change both together.
-- =====================================================================

-- Up to which message everything has arrived, for each person in each chat.
create table if not exists public.chat_deliveries (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  delivered_at timestamptz not null,
  primary key (conversation_id, user_id)
);

create index if not exists idx_chat_deliveries_user on public.chat_deliveries (user_id);

-- The people of a chat may look. Only the functions below write.
alter table public.chat_deliveries enable row level security;
revoke all on public.chat_deliveries from public, anon, authenticated;
grant select on public.chat_deliveries to authenticated;

drop policy if exists chat_deliveries_select on public.chat_deliveries;
create policy chat_deliveries_select on public.chat_deliveries
  for select to authenticated using (public.is_conversation_member(conversation_id, auth.uid()));

-- What was written before today counts as arrived.
insert into public.chat_deliveries (conversation_id, user_id, delivered_at)
select m.conversation_id, m.user_id, now() from public.conversation_members m
on conflict do nothing;

-- Whoever joins later has nothing to do with what was written before.
create or replace function public.start_deliveries()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.chat_deliveries as d (conversation_id, user_id, delivered_at)
  values (new.conversation_id, new.user_id, now())
  on conflict (conversation_id, user_id) do update
  set delivered_at = greatest(d.delivered_at, excluded.delivered_at);
  return null;
exception when others then
  raise warning 'No ticks: %', sqlerrm; -- nobody must be kept out of a chat by this
  return null;
end;
$$;

drop trigger if exists start_deliveries on public.conversation_members;
create trigger start_deliveries after insert on public.conversation_members
  for each row execute function public.start_deliveries();

-- "I have everything." The open app calls it when a message has come in.
-- Only chats with something new are written, because every change is told to all
-- who have that chat open.
create or replace function public.mark_chats_delivered()
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.chat_deliveries as d (conversation_id, user_id, delivered_at)
  select mine.conversation_id, mine.user_id, newest.created_at
  from public.conversation_members mine
  left join public.chat_deliveries had
    on had.conversation_id = mine.conversation_id and had.user_id = mine.user_id
  cross join lateral (
    select m.created_at
    from public.messages m
    where m.conversation_id = mine.conversation_id
      and m.sender_id <> mine.user_id
      and m.created_at > coalesce(had.delivered_at, mine.created_at)
    order by m.created_at desc
    limit 1
  ) newest
  where mine.user_id = auth.uid()
  order by mine.conversation_id
  on conflict (conversation_id, user_id) do update
  set delivered_at = excluded.delivered_at
  where d.delivered_at < excluded.delivered_at;
$$;

-- "This message has arrived." A phone calls it when it gets the notification,
-- while the app is closed. The phone's address says whose it is.
create or replace function public.message_arrived(target_message_id uuid, device_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.chat_deliveries as d (conversation_id, user_id, delivered_at)
  select m.conversation_id, member.user_id, m.created_at
  from public.push_devices phone
  join public.messages m on m.id = target_message_id and m.sender_id <> phone.user_id
  join public.conversation_members member
    on member.conversation_id = m.conversation_id and member.user_id = phone.user_id
  where phone.token = device_token
  on conflict (conversation_id, user_id) do update
  set delivered_at = excluded.delivered_at
  where d.delivered_at < excluded.delivered_at;
$$;

-- What has been read has arrived, also on devices with an older version of the app.
create or replace function public.note_delivery_by_reading()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.chat_deliveries as d (conversation_id, user_id, delivered_at)
  select m.conversation_id, f.user_id, max(m.created_at)
  from fresh f
  join public.messages m on m.id = f.message_id
  join public.conversation_members member
    on member.conversation_id = m.conversation_id and member.user_id = f.user_id
  group by m.conversation_id, f.user_id
  order by m.conversation_id, f.user_id
  on conflict (conversation_id, user_id) do update
  set delivered_at = excluded.delivered_at
  where d.delivered_at < excluded.delivered_at;
  return null;
exception when others then
  raise warning 'No ticks: %', sqlerrm; -- reading goes on without it
  return null;
end;
$$;

drop trigger if exists note_delivery_by_reading on public.message_reads;
create trigger note_delivery_by_reading after insert on public.message_reads
  referencing new table as fresh
  for each statement execute function public.note_delivery_by_reading();

revoke all on function
  public.start_deliveries(),
  public.mark_chats_delivered(),
  public.message_arrived(uuid, text),
  public.note_delivery_by_reading()
from public, anon, authenticated;
grant execute on function public.mark_chats_delivered() to authenticated;
grant execute on function public.message_arrived(uuid, text) to anon, authenticated;

-- The sender's ticks change at once.
do $$
begin
  alter publication supabase_realtime add table public.chat_deliveries;
exception when duplicate_object then null;
end $$;


-- =====================================================================
-- 12. WHEN A MESSAGE WAS DELIVERED AND READ
-- The same as supabase/message-info.sql, which adds it to a database that is
-- already in use. Change both together.
-- =====================================================================

-- chat_deliveries only knows up to which message everything has arrived. Here
-- stands at which moment it got that far.
create table if not exists public.delivery_times (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  up_to timestamptz not null,
  arrived_at timestamptz,                          -- null: not known when
  primary key (conversation_id, user_id, up_to)
);

-- Nobody reads it directly, only get_message_info() does.
alter table public.delivery_times enable row level security;
revoke all on public.delivery_times from public, anon, authenticated;

insert into public.delivery_times (conversation_id, user_id, up_to, arrived_at)
select d.conversation_id, d.user_id, d.delivered_at, null from public.chat_deliveries d
where not exists (
  select 1 from public.delivery_times t
  where t.conversation_id = d.conversation_id and t.user_id = d.user_id
);

create or replace function public.note_delivery_time()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.delivery_times (conversation_id, user_id, up_to, arrived_at)
  values (new.conversation_id, new.user_id, new.delivered_at, clock_timestamp())
  on conflict do nothing;
  return null;
exception when others then
  raise warning 'No delivery time: %', sqlerrm; -- ticks and reading go on without it
  return null;
end;
$$;

drop trigger if exists note_delivery_time on public.chat_deliveries;
create trigger note_delivery_time after insert or update of delivered_at on public.chat_deliveries
  for each row execute function public.note_delivery_time();

-- Only the sender gets an answer. One row for each person who was in the chat
-- when the message was sent.
create or replace function public.get_message_info(target_message_id uuid)
returns table (
  user_id uuid,
  display_name text,
  avatar_url text,
  is_delivered boolean,
  delivered_at timestamptz,
  read_at timestamptz
)
language sql
security definer
set search_path = ''
stable
as $$
  select
    member.user_id,
    person.display_name,
    person.avatar_url,
    r.read_at is not null or coalesce(d.delivered_at >= m.created_at, false),
    -- What has been read had arrived by then.
    case when came.arrived_at is null then null else least(came.arrived_at, r.read_at) end,
    r.read_at
  from public.messages m
  join public.conversation_members member
    on member.conversation_id = m.conversation_id
   and member.user_id <> m.sender_id
   and member.created_at <= m.created_at
  left join public.profiles person on person.id = member.user_id
  left join public.message_reads r on r.message_id = m.id and r.user_id = member.user_id
  left join public.chat_deliveries d on d.conversation_id = m.conversation_id and d.user_id = member.user_id
  left join lateral (
    select t.arrived_at
    from public.delivery_times t
    where t.conversation_id = m.conversation_id and t.user_id = member.user_id and t.up_to >= m.created_at
    order by t.up_to
    limit 1
  ) came on true
  where m.id = target_message_id
    and m.sender_id = auth.uid()
    and public.is_conversation_member(m.conversation_id, auth.uid())
  order by person.display_name;
$$;

revoke all on function public.note_delivery_time(), public.get_message_info(uuid) from public, anon, authenticated;
grant execute on function public.get_message_info(uuid) to authenticated;


-- =====================================================================
-- Done. Every table, policy, RPC, realtime channel and storage bucket
-- the Elelany app calls is now provisioned.
-- =====================================================================
