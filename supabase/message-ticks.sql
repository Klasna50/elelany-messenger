-- =====================================================================
-- Elelany: two ticks when a message has reached the other person's device
--
-- Supabase -> SQL Editor -> New query -> paste everything -> Run.
-- It only adds one table, four functions and two triggers. Messages, people
-- and files are not touched. If any step fails, nothing is changed. Running it
-- twice is harmless. Without it the app works and shows two ticks at once.
-- =====================================================================

begin;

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

commit;

-- The app may ask for the table at once.
notify pgrst, 'reload schema';

-- Should say "OK".
select 'message ticks' as item,
  case when (select relrowsecurity from pg_class where oid = 'public.chat_deliveries'::regclass)
        and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'chat_deliveries') = 1
        and (select count(*) from pg_trigger where tgname in ('start_deliveries', 'note_delivery_by_reading')) = 2
        and to_regprocedure('public.mark_chats_delivered()') is not null
        and to_regprocedure('public.message_arrived(uuid,text)') is not null
        and exists (select 1 from pg_publication_tables
                    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_deliveries')
        and not exists (select 1 from public.conversation_members m
                        where not exists (select 1 from public.chat_deliveries d
                                          where d.conversation_id = m.conversation_id and d.user_id = m.user_id))
    then 'OK' else 'NOT READY' end as result;
