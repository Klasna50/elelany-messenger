-- Elelany: notifications on phones for messages, reactions and calls.
-- Supabase -> SQL Editor -> New query -> paste everything -> Run.
--
-- It only adds things. It does not touch messages, people or files.
-- If any step fails, nothing is changed. It is safe to run twice.
--
-- How it works: a new message, reaction or call leaves a note in push_jobs and
-- sends the number of that note to the website (netlify/functions/push). The
-- website hands the number to take_push_job(), learns whom to tell, and tells
-- Apple or Google. The number cannot be guessed and is used up by asking, so
-- nobody else can read anything this way.

begin;

-- Lets the database call the website. Supabase brings it along.
create extension if not exists pg_net with schema extensions;

-- 1. Tables --------------------------------------------------------------------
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

-- 2. What the app calls --------------------------------------------------------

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

-- 3. What the website asks -----------------------------------------------------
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

-- 4. Noticing that something happened ------------------------------------------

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

-- 5. Who may call what ---------------------------------------------------------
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

-- 6. Trying it out -------------------------------------------------------------
-- A made-up message, reaction and call go through all of this, between two people
-- who have a chat. Then they are taken back, so nobody sees or hears any of it.
-- Should this database differ from what the script expects, it stops here and
-- nothing is changed.
do $$
declare
  v_chat uuid;
  v_people uuid[];
  v_message uuid;
  v_call uuid;
  v_noticed text;
begin
  select m.conversation_id, array_agg(m.user_id) into v_chat, v_people
  from public.conversation_members m
  group by m.conversation_id
  having count(*) > 1
  limit 1;

  if v_chat is not null then
    insert into public.push_devices (token, user_id, kind, shown_chats)
    values ('made-up-1', v_people[1], 'apns', array[v_chat]), ('made-up-2', v_people[2], 'fcm', array[v_chat]);

    insert into public.messages (conversation_id, sender_id, body_text, body_html)
    values (v_chat, v_people[1], 'Made up', 'Made up')
    returning id into v_message;
    insert into public.reactions (message_id, user_id, emoji) values (v_message, v_people[2], '👍');
    insert into public.message_reads (message_id, user_id) values (v_message, v_people[2]);

    insert into public.calls (conversation_id, caller_id, mode, status)
    values (v_chat, v_people[1], 'voice', 'ringing')
    returning id into v_call;
    insert into public.call_signals (call_id, conversation_id, sender_id, recipient_id, type, payload)
    values (v_call, v_chat, v_people[1], v_people[2], 'incoming-call', '{}');

    select string_agg(kind, ', ' order by kind) into v_noticed from public.push_jobs where created_at = now();
    if v_noticed is distinct from 'incoming-call, message, reaction, read' then
      raise exception 'Only this was noticed: %', v_noticed;
    end if;
    perform public.take_push_job(id) from public.push_jobs where created_at = now();
  end if;

  raise exception using errcode = 'UNDO0';
exception
  when sqlstate 'UNDO0' then null; -- takes back everything since "begin" above
end;
$$;

commit;

notify pgrst, 'reload schema';

-- The result. Every line should say "true". Send a picture of it to Claude.
select 'The database can call the website' as "part", exists (select 1 from pg_extension where extname = 'pg_net') as "in place"
union all
select 'Tables', count(*) = 2 from pg_tables
where schemaname = 'public' and tablename in ('push_devices', 'push_jobs') and rowsecurity
union all
select 'Functions', count(*) = 7 from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in ('save_push_device', 'forget_push_device', 'decline_call', 'take_push_job', 'add_push_job', 'note_news', 'note_reading')
union all
select 'Messages, reactions, calls and reading are noticed', count(*) = 4 from pg_trigger where tgname = 'tell_phones';
