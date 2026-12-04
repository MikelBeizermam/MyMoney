-- Personal tokens for the iOS Shortcuts "Wallet" automation.
-- The automation POSTs each Apple Pay payment to the `log-transaction` Edge Function
-- with this token, so no app (and no login session) is needed on the phone.
--
-- Only a SHA-256 hash is stored; the plain token is shown to the user once.
-- No RLS policies: the table is reachable only through the functions below
-- and by the Edge Function (service role).
create table public.shortcut_tokens (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  token_hash   text not null unique,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);

comment on table public.shortcut_tokens is 'One Shortcuts token per user (SHA-256 hash only). Used by the log-transaction Edge Function.';

alter table public.shortcut_tokens enable row level security;
revoke all on table public.shortcut_tokens from anon, authenticated;

-- Creates (or replaces) the caller's token and returns it in plain text, once.
create or replace function public.create_shortcut_token()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid   uuid := auth.uid();
  token text;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;

  token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

  insert into public.shortcut_tokens (user_id, token_hash)
  values (uid, encode(sha256(convert_to(token, 'UTF8')), 'hex'))
  on conflict (user_id) do update
    set token_hash = excluded.token_hash, created_at = now(), last_used_at = null;

  return token;
end;
$$;

-- Whether the caller has a token, and when it was last used.
create or replace function public.shortcut_token_status()
returns table (created_at timestamptz, last_used_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select t.created_at, t.last_used_at
  from public.shortcut_tokens t
  where t.user_id = auth.uid();
$$;

-- Disconnects the automation: the old link stops working immediately.
create or replace function public.delete_shortcut_token()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.shortcut_tokens where user_id = auth.uid();
$$;

revoke all on function public.create_shortcut_token() from public, anon;
revoke all on function public.shortcut_token_status() from public, anon;
revoke all on function public.delete_shortcut_token() from public, anon;
grant execute on function public.create_shortcut_token() to authenticated;
grant execute on function public.shortcut_token_status() to authenticated;
grant execute on function public.delete_shortcut_token() to authenticated;
