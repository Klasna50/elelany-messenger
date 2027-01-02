-- =====================================================================
-- "Info" of a sent message: when it was delivered and when it was read.
-- For a database that is already in use. Run it once in Supabase, in the SQL
-- editor; running it again changes nothing. It needs message-ticks.sql, which
-- has been in place since version 1.1.75. schema.sql has the same as part 12:
-- change both together.
--
-- Messages from before today show that they were delivered, but not when,
-- because nobody has noted that. When they were read has always been noted.
-- =====================================================================

begin;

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

commit;

-- The answer should be "ready".
select case
  when to_regprocedure('public.get_message_info(uuid)') is not null
   and exists (select 1 from pg_trigger where tgname = 'note_delivery_time' and not tgisinternal)
  then 'ready' else 'something is missing' end as message_info;
