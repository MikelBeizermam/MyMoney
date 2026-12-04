-- Each user's own list of cards (name + color), editable in the web app.
-- Transactions keep storing the card *name* (unchanged contract with the iOS app);
-- renaming a card goes through rename_card(), which updates its transactions too.
create table public.cards (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  color      text not null default '#9CA3AF',
  position   integer not null default 0,
  created_at timestamptz not null default now(),
  constraint cards_user_name_unique unique (user_id, name)
);

comment on table public.cards is 'Cards per user. transactions.card holds the card name.';

create index cards_user_id_idx on public.cards (user_id, position);

alter table public.cards enable row level security;
create policy "Users read own cards"   on public.cards for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users insert own cards" on public.cards for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users update own cards" on public.cards for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users delete own cards" on public.cards for delete to authenticated using ((select auth.uid()) = user_id);

alter publication supabase_realtime add table public.cards;

-- Renames a card and moves all of its transactions to the new name, in one transaction.
-- updated_at is bumped so the iOS app picks the change up on its next sync.
create or replace function public.rename_card(card_id uuid, new_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid      uuid := auth.uid();
  old_name text;
  clean    text := btrim(new_name);
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  if clean = '' or char_length(clean) > 40 then
    raise exception 'invalid card name';
  end if;

  select c.name into old_name from public.cards c where c.id = card_id and c.user_id = uid;
  if old_name is null then
    raise exception 'card not found';
  end if;
  if old_name = clean then
    return;
  end if;

  update public.cards set name = clean where id = card_id and user_id = uid;
  update public.transactions
    set card = clean, updated_at = now()
    where user_id = uid and card = old_name;
end;
$$;

revoke all on function public.rename_card(uuid, text) from public, anon;
grant execute on function public.rename_card(uuid, text) to authenticated;
