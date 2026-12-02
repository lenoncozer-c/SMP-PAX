create table if not exists public.smp_profiles (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  app_user_id text not null unique,
  login text not null unique,
  full_name text not null,
  role text not null default 'user' check (role in ('admin', 'user')),
  active boolean not null default true,
  permissions jsonb not null default '{}'::jsonb check (jsonb_typeof(permissions) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.smp_state (
  id smallint primary key check (id = 1),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  version bigint not null default 1 check (version > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table if not exists public.smp_audit_log (
  id bigint generated always as identity primary key,
  actor uuid references auth.users(id) on delete set null,
  action text not null,
  subject text,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create table if not exists public.smp_bootstrap_claim (
  id smallint primary key check (id = 1),
  claimed_at timestamptz not null default now(),
  claimed_by uuid references auth.users(id) on delete set null
);

create index if not exists smp_profiles_active_login_idx on public.smp_profiles (login) where active;
create index if not exists smp_audit_log_created_at_idx on public.smp_audit_log (created_at desc);

alter table public.smp_profiles enable row level security;
alter table public.smp_state enable row level security;
alter table public.smp_audit_log enable row level security;
alter table public.smp_bootstrap_claim enable row level security;

revoke all on table public.smp_profiles from anon, authenticated;
revoke all on table public.smp_state from anon, authenticated;
revoke all on table public.smp_audit_log from anon, authenticated;
revoke all on table public.smp_bootstrap_claim from anon, authenticated;
revoke all on sequence public.smp_audit_log_id_seq from anon, authenticated;

insert into public.smp_state (id, data)
values (
  1,
  '{
    "clientes": [],
    "familias": [],
    "graxas": [],
    "kaizenSugestoes": [],
    "kaizenProjetos": [],
    "atividades": [],
    "kaizenSeq": 0,
    "usuarios": [],
    "procedures": {
      "departments": [
        {"id":"dep0","name":"Qualidade"},
        {"id":"dep1","name":"Produção"},
        {"id":"dep2","name":"Recursos Humanos"},
        {"id":"dep3","name":"Logística"},
        {"id":"dep4","name":"Manutenção"},
        {"id":"dep5","name":"Comercial"},
        {"id":"dep6","name":"Financeiro"},
        {"id":"dep7","name":"Segurança do Trabalho"}
      ],
      "types": [
        {"id":"procedure","name":"Procedimentos"},
        {"id":"form","name":"Formulários"}
      ],
      "documents": []
    },
    "auditorias5s": {"setores": [], "checklists": [], "auditorias": []}
  }'::jsonb
)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('smp-private', 'smp-private', false, 31457280, array['application/pdf', 'image/png', 'image/jpeg'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
