-- =====================================================================
-- Elelany: chats marked as unread, the same on all devices of a person
--
-- Supabase -> SQL Editor -> New query -> paste everything -> Run.
-- It only adds one new table; nothing that exists is changed. Running it twice
-- is harmless. Without it the app works, but a mark stays on the one device.
-- =====================================================================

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

-- The app may ask for the table at once.
notify pgrst, 'reload schema';

-- Should say "OK".
select 'unread marks' as item,
  case when (select relrowsecurity from pg_class where oid = 'public.chat_unread_marks'::regclass)
        and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'chat_unread_marks') = 3
        and exists (select 1 from pg_publication_tables
                    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_unread_marks')
    then 'OK' else 'NOT READY' end as result;
