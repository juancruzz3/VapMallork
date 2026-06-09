create table if not exists public.app_state (
  store_id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.app_state enable row level security;

drop policy if exists "app_state_public_read" on public.app_state;
drop policy if exists "app_state_public_write" on public.app_state;

create policy "app_state_public_read"
on public.app_state
for select
using (true);

create policy "app_state_public_write"
on public.app_state
for all
using (true)
with check (true);

alter publication supabase_realtime add table public.app_state;
