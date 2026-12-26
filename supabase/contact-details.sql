-- =====================================================================
-- Elelany — contact info that people choose to show in their profile
--
-- Run this once in the Supabase SQL Editor. It only adds one new table and
-- one function; nothing that exists is changed. Running it twice is harmless.
-- The app works without it, but then shows no contact info.
-- =====================================================================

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

-- The app may ask for the table at once.
notify pgrst, 'reload schema';

-- Should say "OK".
select 'contact info' as item,
  case when (select relrowsecurity from pg_class where oid = 'public.contact_details'::regclass)
        and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'contact_details') = 4
    then 'OK' else 'NOT READY' end as result;
