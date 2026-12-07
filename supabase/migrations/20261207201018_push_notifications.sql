-- Web push notifications for the home-screen web app.
-- Each device that turned notifications on stores its push subscription here;
-- the log-transaction Edge Function notifies them after every Apple Pay payment.
create table public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint     text not null unique,
  p256dh       text not null,
  auth         text not null,
  user_agent   text not null default '',
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);

comment on table public.push_subscriptions is 'Web push subscriptions (one per device/browser).';
create index push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
create policy "Users read own push subscriptions"   on public.push_subscriptions for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users insert own push subscriptions" on public.push_subscriptions for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users update own push subscriptions" on public.push_subscriptions for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users delete own push subscriptions" on public.push_subscriptions for delete to authenticated using ((select auth.uid()) = user_id);

-- VAPID keys live in Supabase Vault (secrets 'vapid_public_key' and 'vapid_private_key',
-- created outside of migrations). Only the service role (Edge Functions) can read them.
create or replace function public.get_vapid_keys()
returns table (public_key text, private_key text)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select decrypted_secret from vault.decrypted_secrets where name = 'vapid_public_key'),
    (select decrypted_secret from vault.decrypted_secrets where name = 'vapid_private_key');
$$;

revoke all on function public.get_vapid_keys() from public, anon, authenticated;
grant execute on function public.get_vapid_keys() to service_role;
