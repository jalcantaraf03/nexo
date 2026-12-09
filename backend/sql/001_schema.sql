-- Nexo · Esquema Supabase (P2)
-- Basado en specs/SUPABASE-MIGRATION.md. Piloto de un solo tenant (la empresa),
-- pero se modela organization_id igual para no reescribir el esquema si se
-- suma un segundo cliente más adelante.

create extension if not exists pgcrypto;

-- ============= ENUMS =============

do $$ begin
  create type request_status as enum (
    'pending', 'collecting', 'blocked', 'human_review', 'ready_for_entry',
    'closed', 'revoked', 'expired'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type candidate_access_status as enum (
    'active', 'blocked_document_mismatch', 'completed', 'revoked', 'expired'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type document_status as enum (
    'not_uploaded', 'uploading', 'analyzing', 'received_pending_review', 'validated',
    'blocked_wrong_document', 'blocked_identity_mismatch', 'blocked_low_confidence',
    'blocked_invalid_format', 'blocked_illegible', 'blocked_expired',
    'blocked_missing_page', 'blocked_malware', 'replacing'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type review_status as enum (
    'not_reviewed', 'pending_human', 'approved', 'needs_correction', 'correction_requested'
  );
exception when duplicate_object then null; end $$;

-- ============= TABLAS =============

create table if not exists organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create table if not exists recruiter_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  legacy_id text,
  auth_user_id uuid,
  name text not null,
  email text not null unique,
  password_hash text,
  role text not null default 'recruiter',
  whatsapp_sender_id text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists recruiter_sessions (
  id uuid primary key default gen_random_uuid(),
  recruiter_id uuid not null references recruiter_members(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists candidates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  legacy_id text,
  name text not null,
  email text,
  phone_e164 text,
  rut text,
  initials text,
  role text,
  status_label text,
  has_disability boolean not null default false,
  accommodation_notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists document_definitions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  code text not null,
  name text not null,
  short_name text,
  rule text,
  accepted_mime_types text,
  required boolean not null default true,
  version text not null default 'v1.0',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, code)
);

create table if not exists document_profiles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  code text not null,
  name text not null,
  form_name text,
  description text,
  roles jsonb not null default '[]'::jsonb,
  version text not null default 'v1.0',
  status text not null default 'Activa',
  owner text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

create table if not exists profile_document_requirements (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references document_profiles(id) on delete cascade,
  document_definition_id uuid not null references document_definitions(id) on delete cascade,
  sort_order int not null default 0,
  required boolean not null default true,
  unique (profile_id, document_definition_id)
);

create table if not exists document_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  legacy_id text,
  candidate_id uuid not null references candidates(id) on delete cascade,
  profile_id uuid references document_profiles(id),
  profile_version text,
  recruiter_id uuid references recruiter_members(id),
  role text,
  request_status request_status not null default 'pending',
  candidate_access_status candidate_access_status not null default 'active',
  blocking_document_id text,
  block_reason_code text,
  block_message text,
  token_hash text unique,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists request_documents (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references document_requests(id) on delete cascade,
  document_definition_id uuid references document_definitions(id),
  document_code text not null,
  expected_document_type text,
  document_status document_status not null default 'not_uploaded',
  review_status review_status not null default 'not_reviewed',
  correction_message text,
  filename text,
  uploaded_at timestamptz,
  extracted_json jsonb,
  alerts_json jsonb not null default '[]'::jsonb,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (request_id, document_code)
);

create table if not exists audit_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  request_id uuid references document_requests(id) on delete cascade,
  actor_type text not null default 'recruitment',
  action text not null,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists training_cases (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  legacy_id text,
  case_json jsonb not null,
  scenario text,
  expected_decision text,
  actual_decision text,
  alignment_status text,
  created_at timestamptz not null default now()
);

-- ============= INDICES =============

create index if not exists idx_candidates_org on candidates(organization_id);
create index if not exists idx_requests_org on document_requests(organization_id);
create index if not exists idx_requests_candidate on document_requests(candidate_id);
create index if not exists idx_requests_token_hash on document_requests(token_hash);
create index if not exists idx_request_documents_request on request_documents(request_id);
create index if not exists idx_audit_request on audit_events(request_id);
create index if not exists idx_training_cases_org on training_cases(organization_id);

-- ============= RLS =============

alter table organizations enable row level security;
alter table recruiter_members enable row level security;
alter table recruiter_sessions enable row level security;
alter table candidates enable row level security;
alter table document_definitions enable row level security;
alter table document_profiles enable row level security;
alter table profile_document_requirements enable row level security;
alter table document_requests enable row level security;
alter table request_documents enable row level security;
alter table audit_events enable row level security;
alter table training_cases enable row level security;

-- El backend accede siempre con la service_role key (nunca llega al frontend),
-- que ya bypassea RLS por diseño de Supabase. Estas policies son la base para
-- cuando exista acceso directo desde el cliente (Supabase Auth, más adelante);
-- por ahora, sin policies permisivas para anon/authenticated, cualquier acceso
-- que no sea con la service key queda bloqueado por defecto.
