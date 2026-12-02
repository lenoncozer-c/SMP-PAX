create table if not exists public.smp_bootstrap_claim (
  id smallint primary key check (id = 1),
  claimed_at timestamptz not null default now(),
  claimed_by uuid references auth.users(id) on delete set null
);

alter table public.smp_bootstrap_claim enable row level security;
revoke all on table public.smp_bootstrap_claim from anon, authenticated;
