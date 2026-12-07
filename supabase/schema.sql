-- This script is safe to run more than once.
-- Existing types, tables, indexes, triggers, and policies are kept or replaced.


-- ============================================================
-- DATASYNC: INITIAL DATABASE SCHEMA
-- Supabase Postgres + Supabase Auth + Cloudflare R2
-- Single-organization application
-- ============================================================

create extension if not exists pgcrypto;

-- ============================================================
-- 1. ENUM TYPES
-- ============================================================

-- Safe to re-run when these types were created by an earlier apply.
do $$
begin
  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'app_role'
  ) then
    create type public.app_role as enum ('admin', 'user');
  end if;

  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'account_status'
  ) then
    create type public.account_status as enum ('active', 'inactive');
  end if;

  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'comparison_status'
  ) then
    create type public.comparison_status as enum (
      'draft', 'processing', 'completed', 'failed', 'cancelled'
    );
  end if;

  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'comparison_record_status'
  ) then
    create type public.comparison_record_status as enum (
      'fully_matched', 'mismatched', 'missing_in_legacy', 'missing_in_target'
    );
  end if;

  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'comparison_file_type'
  ) then
    create type public.comparison_file_type as enum (
      'legacy', 'target', 'mapping', 'export'
    );
  end if;

  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'file_upload_status'
  ) then
    create type public.file_upload_status as enum (
      'pending', 'uploaded', 'failed', 'deleted'
    );
  end if;
end $$;

-- ============================================================
-- 2. COMMON UPDATED_AT TRIGGER
-- ============================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================
-- 3. USER PROFILES
-- Extends Supabase auth.users
-- ============================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,

  email text not null unique,
  full_name text,
  avatar_url text,

  role public.app_role not null default 'user',
  status public.account_status not null default 'active',

  invited_by uuid references public.profiles(id) on delete set null,

  last_login_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_role_idx
  on public.profiles(role);

create index if not exists profiles_status_idx
  on public.profiles(status);

create index if not exists profiles_created_at_idx
  on public.profiles(created_at desc);

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

-- Create a profile whenever a Supabase Auth user is created.
-- Every new user starts as a normal user.
-- Initial administrator promotion happens through a trusted
-- server-side bootstrap process.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (
    id,
    email,
    full_name,
    avatar_url,
    status
  )
  values (
    new.id,
    new.email,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name'
    ),
    new.raw_user_meta_data ->> 'avatar_url',
    'inactive'
  )
  on conflict (id) do update
  set
    email = excluded.email,
    full_name = coalesce(
      public.profiles.full_name,
      excluded.full_name
    ),
    avatar_url = coalesce(
      public.profiles.avatar_url,
      excluded.avatar_url
    );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Prevent normal authenticated users from changing their own
-- role or account status through direct database requests.
-- Trusted service-role operations can still update these fields.

create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.role() <> 'service_role' then
    if new.role is distinct from old.role
       or new.status is distinct from old.status then
      raise exception 'You cannot modify your own role or account status';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists protect_profile_privileges_trigger on public.profiles;
create trigger protect_profile_privileges_trigger
before update on public.profiles
for each row execute function public.protect_profile_privileges();

-- ============================================================
-- 4. AUTHORIZATION HELPERS
-- SECURITY DEFINER avoids RLS recursion when checking profiles.
-- ============================================================

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and status = 'active'
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
      and status = 'active'
  );
$$;

grant execute on function public.is_active_user() to authenticated;
grant execute on function public.is_admin() to authenticated;

-- ============================================================
-- 5. MAPPING CONFIGURATIONS
-- Supports personal and shared mappings.
-- ============================================================

create table if not exists public.mapping_configs (
  id uuid primary key default gen_random_uuid(),

  name text not null,
  description text,

  owner_id uuid not null
    references public.profiles(id) on delete cascade,

  is_shared boolean not null default false,

  -- Original source and target header definitions.
  source_headers jsonb not null default '[]'::jsonb,
  target_headers jsonb not null default '[]'::jsonb,

  -- Example:
  -- [
  --   {
  --     "source": "customer_id",
  --     "target": "Client ID",
  --     "confidence": 0.98,
  --     "status": "confirmed"
  --   }
  -- ]
  mappings jsonb not null default '[]'::jsonb,

  -- Example:
  -- {
  --   "columns": ["customer_id"],
  --   "type": "single"
  -- }
  primary_key_config jsonb not null default '{}'::jsonb,

  -- Example:
  -- {
  --   "trimWhitespace": true,
  --   "caseInsensitive": false,
  --   "normalizeDates": true
  -- }
  normalization_config jsonb not null default '{}'::jsonb,

  version integer not null default 1
    check (version > 0),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint mapping_name_not_empty
    check (length(trim(name)) > 0)
);

create index if not exists mapping_configs_owner_idx
  on public.mapping_configs(owner_id);

create index if not exists mapping_configs_shared_idx
  on public.mapping_configs(is_shared);

create index if not exists mapping_configs_updated_at_idx
  on public.mapping_configs(updated_at desc);

drop trigger if exists mapping_configs_updated_at on public.mapping_configs;
create trigger mapping_configs_updated_at
before update on public.mapping_configs
for each row execute function public.set_updated_at();

-- ============================================================
-- 6. COMPARISONS
-- Stores permanent metadata and summary statistics.
-- Detailed results are stored separately.
-- ============================================================

create table if not exists public.comparisons (
  id uuid primary key default gen_random_uuid(),

  created_by uuid not null
    references public.profiles(id) on delete restrict,

  name text not null,

  status public.comparison_status not null default 'draft',

  -- Selected source and target worksheets.
  legacy_sheet_name text,
  target_sheet_name text,

  -- Mapping configuration used for this comparison.
  mapping_config_id uuid
    references public.mapping_configs(id) on delete set null,

  -- Snapshot preserves the exact configuration used,
  -- even if the original mapping is modified later.
  mapping_snapshot jsonb not null default '{}'::jsonb,

  primary_key_config jsonb not null default '{}'::jsonb,
  normalization_config jsonb not null default '{}'::jsonb,

  -- Permanent summary statistics.
  summary jsonb not null default '{}'::jsonb,

  legacy_row_count bigint not null default 0,
  target_row_count bigint not null default 0,

  fully_matched_count bigint not null default 0,
  mismatched_count bigint not null default 0,
  missing_in_legacy_count bigint not null default 0,
  missing_in_target_count bigint not null default 0,

  mismatched_cells_count bigint not null default 0,

  match_percentage numeric(7,4)
    not null default 0
    check (match_percentage between 0 and 100),

  error_message text,

  started_at timestamptz,
  completed_at timestamptz,

  -- Detailed result expiration is independent of summary retention.
  results_expires_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint comparison_name_not_empty
    check (length(trim(name)) > 0),

  constraint comparison_counts_nonnegative
    check (
      legacy_row_count >= 0
      and target_row_count >= 0
      and fully_matched_count >= 0
      and mismatched_count >= 0
      and missing_in_legacy_count >= 0
      and missing_in_target_count >= 0
      and mismatched_cells_count >= 0
    )
);

create index if not exists comparisons_created_by_idx
  on public.comparisons(created_by);

create index if not exists comparisons_status_idx
  on public.comparisons(status);

create index if not exists comparisons_created_at_idx
  on public.comparisons(created_at desc);

create index if not exists comparisons_results_expiration_idx
  on public.comparisons(results_expires_at)
  where results_expires_at is not null;

create index if not exists comparisons_mapping_config_idx
  on public.comparisons(mapping_config_id);

drop trigger if exists comparisons_updated_at on public.comparisons;
create trigger comparisons_updated_at
before update on public.comparisons
for each row execute function public.set_updated_at();

-- ============================================================
-- 7. COMPARISON FILES
-- Stores Cloudflare R2 object metadata.
-- No actual files or permanent URLs are stored in Postgres.
-- ============================================================

create table if not exists public.comparison_files (
  id uuid primary key default gen_random_uuid(),

  comparison_id uuid not null
    references public.comparisons(id) on delete cascade,

  uploaded_by uuid not null
    references public.profiles(id) on delete restrict,

  file_type public.comparison_file_type not null,

  upload_status public.file_upload_status
    not null default 'pending',

  original_filename text not null,

  -- Unique server-generated R2 object key.
  object_key text not null unique,

  content_type text,
  file_extension text,

  file_size_bytes bigint
    check (file_size_bytes is null or file_size_bytes >= 0),

  -- Selected worksheet, if applicable.
  sheet_name text,

  -- Parsing information.
  row_count bigint,
  column_count integer,

  -- Initial file statistics and optional processing metadata.
  metadata jsonb not null default '{}'::jsonb,

  uploaded_at timestamptz,
  expires_at timestamptz,

  deleted_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists comparison_files_comparison_idx
  on public.comparison_files(comparison_id);

create index if not exists comparison_files_uploaded_by_idx
  on public.comparison_files(uploaded_by);

create index if not exists comparison_files_expiration_idx
  on public.comparison_files(expires_at)
  where expires_at is not null;

create index if not exists comparison_files_type_idx
  on public.comparison_files(file_type);

drop trigger if exists comparison_files_updated_at on public.comparison_files;
create trigger comparison_files_updated_at
before update on public.comparison_files
for each row execute function public.set_updated_at();

-- ============================================================
-- 8. COMPARISON RESULTS
-- Each row represents one reconciled record.
-- Original values are preserved in JSONB.
-- This table is eligible for 30-day retention cleanup.
-- ============================================================

create table if not exists public.comparison_results (
  id uuid primary key default gen_random_uuid(),

  comparison_id uuid not null
    references public.comparisons(id) on delete cascade,

  -- Canonical representation of the configured primary key.
  record_key jsonb not null,

  -- Collision-safe deterministic hash generated by application.
  record_key_hash text not null,

  -- Readable primary key used for search and display.
  record_key_text text not null,

  status public.comparison_record_status not null,

  -- Original source values.
  legacy_values jsonb not null default '{}'::jsonb,

  -- Original target values.
  target_values jsonb not null default '{}'::jsonb,

  -- Column names containing mismatches.
  mismatched_columns text[] not null default '{}',

  -- Optional extra information for missing or invalid values.
  metadata jsonb not null default '{}'::jsonb,

  created_at timestamptz not null default now(),

  constraint unique_comparison_record
    unique (comparison_id, record_key_hash)
);


-- Older databases may already have comparison_results without this column.
alter table public.comparison_results
  add column if not exists record_key_text text;

update public.comparison_results
set record_key_text = coalesce(record_key_text, record_key_hash, '')
where record_key_text is null;

alter table public.comparison_results
  alter column record_key_text set not null;

create index if not exists comparison_results_comparison_idx
  on public.comparison_results(comparison_id);

create index if not exists comparison_results_status_idx
  on public.comparison_results(comparison_id, status);

create index if not exists comparison_results_created_at_idx
  on public.comparison_results(created_at);

create index if not exists comparison_results_key_text_idx
  on public.comparison_results(comparison_id, record_key_text);

-- ============================================================
-- 9. AUDIT LOGS
-- Records administrative and important application actions.
-- ============================================================

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),

  actor_id uuid
    references public.profiles(id) on delete set null,

  action text not null,

  entity_type text,
  entity_id uuid,

  -- Optional structured context.
  metadata jsonb not null default '{}'::jsonb,

  -- Optional request information.
  ip_address inet,
  user_agent text,

  created_at timestamptz not null default now()
);

create index if not exists audit_logs_actor_idx
  on public.audit_logs(actor_id);

create index if not exists audit_logs_action_idx
  on public.audit_logs(action);

create index if not exists audit_logs_entity_idx
  on public.audit_logs(entity_type, entity_id);

create index if not exists audit_logs_created_at_idx
  on public.audit_logs(created_at desc);

-- ============================================================
-- 10. INVITATIONS AND ONE-TIME ADMIN GRANTS
-- New profiles are inactive until an invitation or the
-- one-time initial-administrator bootstrap activates them.
-- ============================================================

create table if not exists public.invitations (
  id uuid primary key default gen_random_uuid(),

  email text not null unique,
  role public.app_role not null default 'user',

  invited_by uuid references public.profiles(id) on delete set null,

  accepted_at timestamptz,
  created_at timestamptz not null default now(),

  constraint invitations_email_not_empty
    check (length(trim(email)) > 0)
);

create index if not exists invitations_pending_idx
  on public.invitations(created_at desc)
  where accepted_at is null;

create table if not exists public.auth_grants (
  email text primary key,
  grant_type text not null,
  consumed_at timestamptz not null default now(),

  constraint auth_grants_email_not_empty
    check (length(trim(email)) > 0)
);

-- ============================================================
-- 11. ENABLE ROW LEVEL SECURITY
-- ============================================================

alter table public.profiles enable row level security;
alter table public.mapping_configs enable row level security;
alter table public.comparisons enable row level security;
alter table public.comparison_files enable row level security;
alter table public.comparison_results enable row level security;
alter table public.audit_logs enable row level security;
alter table public.invitations enable row level security;
alter table public.auth_grants enable row level security;

revoke all on public.auth_grants from anon, authenticated;

-- ============================================================
-- 12. PROFILE POLICIES
-- ============================================================

drop policy if exists "Users can view their own profile" on public.profiles;
create policy "Users can view their own profile"
on public.profiles
for select
to authenticated
using (
  id = (select auth.uid())
  or (select public.is_admin())
);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
on public.profiles
for update
to authenticated
using (
  id = (select auth.uid())
  and (select public.is_active_user())
)
with check (
  id = (select auth.uid())
  and (select public.is_active_user())
);

drop policy if exists "Admins can view all profiles" on public.profiles;
create policy "Admins can view all profiles"
on public.profiles
for select
to authenticated
using (
  (select public.is_admin())
);

drop policy if exists "Admins can update profiles" on public.profiles;
create policy "Admins can update profiles"
on public.profiles
for update
to authenticated
using (
  (select public.is_admin())
)
with check (
  (select public.is_admin())
);

-- Profile creation is handled by the Auth trigger.
-- Do not allow arbitrary client-side profile insertion/deletion.

-- ============================================================
-- 13. MAPPING POLICIES
-- ============================================================

drop policy if exists "Active users can view accessible mappings" on public.mapping_configs;
create policy "Active users can view accessible mappings"
on public.mapping_configs
for select
to authenticated
using (
  (select public.is_active_user())
  and (
    owner_id = (select auth.uid())
    or is_shared = true
    or (select public.is_admin())
  )
);

drop policy if exists "Users can create personal mappings" on public.mapping_configs;
create policy "Users can create personal mappings"
on public.mapping_configs
for insert
to authenticated
with check (
  (select public.is_active_user())
  and owner_id = (select auth.uid())
  and is_shared = false
);

drop policy if exists "Users can update their personal mappings" on public.mapping_configs;
create policy "Users can update their personal mappings"
on public.mapping_configs
for update
to authenticated
using (
  (select public.is_active_user())
  and owner_id = (select auth.uid())
  and is_shared = false
)
with check (
  (select public.is_active_user())
  and owner_id = (select auth.uid())
  and is_shared = false
);

drop policy if exists "Admins can manage mappings" on public.mapping_configs;
create policy "Admins can manage mappings"
on public.mapping_configs
for all
to authenticated
using (
  (select public.is_admin())
)
with check (
  (select public.is_admin())
);

drop policy if exists "Users can delete their personal mappings" on public.mapping_configs;
create policy "Users can delete their personal mappings"
on public.mapping_configs
for delete
to authenticated
using (
  (select public.is_active_user())
  and owner_id = (select auth.uid())
  and is_shared = false
);

-- ============================================================
-- 14. COMPARISON POLICIES
-- ============================================================

drop policy if exists "Users can view their own comparisons" on public.comparisons;
create policy "Users can view their own comparisons"
on public.comparisons
for select
to authenticated
using (
  (select public.is_active_user())
  and (
    created_by = (select auth.uid())
    or (select public.is_admin())
  )
);

drop policy if exists "Users can create their own comparisons" on public.comparisons;
create policy "Users can create their own comparisons"
on public.comparisons
for insert
to authenticated
with check (
  (select public.is_active_user())
  and created_by = (select auth.uid())
);

drop policy if exists "Users can update their own comparisons" on public.comparisons;
create policy "Users can update their own comparisons"
on public.comparisons
for update
to authenticated
using (
  (select public.is_active_user())
  and (
    created_by = (select auth.uid())
    or (select public.is_admin())
  )
)
with check (
  (select public.is_active_user())
  and (
    created_by = (select auth.uid())
    or (select public.is_admin())
  )
);

drop policy if exists "Users can delete their own draft comparisons" on public.comparisons;
create policy "Users can delete their own draft comparisons"
on public.comparisons
for delete
to authenticated
using (
  (select public.is_active_user())
  and created_by = (select auth.uid())
  and status = 'draft'
);

drop policy if exists "Admins can delete comparisons" on public.comparisons;
create policy "Admins can delete comparisons"
on public.comparisons
for delete
to authenticated
using (
  (select public.is_admin())
);

-- ============================================================
-- 15. COMPARISON FILE POLICIES
-- R2 access itself must also be authorized by Next.js.
-- ============================================================

drop policy if exists "Users can view accessible comparison files" on public.comparison_files;
create policy "Users can view accessible comparison files"
on public.comparison_files
for select
to authenticated
using (
  (select public.is_active_user())
  and exists (
    select 1
    from public.comparisons c
    where c.id = comparison_files.comparison_id
      and (
        c.created_by = (select auth.uid())
        or (select public.is_admin())
      )
  )
);

drop policy if exists "Users can create files for their comparisons" on public.comparison_files;
create policy "Users can create files for their comparisons"
on public.comparison_files
for insert
to authenticated
with check (
  (select public.is_active_user())
  and uploaded_by = (select auth.uid())
  and exists (
    select 1
    from public.comparisons c
    where c.id = comparison_files.comparison_id
      and c.created_by = (select auth.uid())
  )
);

drop policy if exists "Users can update their comparison file metadata" on public.comparison_files;
create policy "Users can update their comparison file metadata"
on public.comparison_files
for update
to authenticated
using (
  (select public.is_active_user())
  and exists (
    select 1
    from public.comparisons c
    where c.id = comparison_files.comparison_id
      and (
        c.created_by = (select auth.uid())
        or (select public.is_admin())
      )
  )
)
with check (
  (select public.is_active_user())
  and exists (
    select 1
    from public.comparisons c
    where c.id = comparison_files.comparison_id
      and (
        c.created_by = (select auth.uid())
        or (select public.is_admin())
      )
  )
);

drop policy if exists "Admins can delete comparison file metadata" on public.comparison_files;
create policy "Admins can delete comparison file metadata"
on public.comparison_files
for delete
to authenticated
using (
  (select public.is_admin())
);

-- ============================================================
-- 16. COMPARISON RESULT POLICIES
-- ============================================================

drop policy if exists "Users can view accessible comparison results" on public.comparison_results;
create policy "Users can view accessible comparison results"
on public.comparison_results
for select
to authenticated
using (
  (select public.is_active_user())
  and exists (
    select 1
    from public.comparisons c
    where c.id = comparison_results.comparison_id
      and (
        c.created_by = (select auth.uid())
        or (select public.is_admin())
      )
  )
);

drop policy if exists "Users can insert results for their comparisons" on public.comparison_results;
create policy "Users can insert results for their comparisons"
on public.comparison_results
for insert
to authenticated
with check (
  (select public.is_active_user())
  and exists (
    select 1
    from public.comparisons c
    where c.id = comparison_results.comparison_id
      and c.created_by = (select auth.uid())
  )
);

drop policy if exists "Users can delete results for their comparisons" on public.comparison_results;
create policy "Users can delete results for their comparisons"
on public.comparison_results
for delete
to authenticated
using (
  (select public.is_active_user())
  and exists (
    select 1
    from public.comparisons c
    where c.id = comparison_results.comparison_id
      and (
        c.created_by = (select auth.uid())
        or (select public.is_admin())
      )
  )
);

-- ============================================================
-- 17. AUDIT LOG POLICIES
-- Writes should be performed by trusted server-side code.
-- ============================================================

drop policy if exists "Admins can view audit logs" on public.audit_logs;
create policy "Admins can view audit logs"
on public.audit_logs
for select
to authenticated
using (
  (select public.is_admin())
);

-- No authenticated client insert/update/delete policies.
-- Use the trusted server-side service role for audit writes.

-- ============================================================
-- 18. INVITATION POLICIES
-- Acceptance is performed by trusted server-side code.
-- auth_grants has no client policies.
-- ============================================================

drop policy if exists "Admins can view invitations" on public.invitations;
create policy "Admins can view invitations"
on public.invitations
for select
to authenticated
using (
  (select public.is_admin())
);

drop policy if exists "Admins can create invitations" on public.invitations;
create policy "Admins can create invitations"
on public.invitations
for insert
to authenticated
with check (
  (select public.is_admin())
);

drop policy if exists "Admins can update invitations" on public.invitations;
create policy "Admins can update invitations"
on public.invitations
for update
to authenticated
using (
  (select public.is_admin())
)
with check (
  (select public.is_admin())
);

drop policy if exists "Admins can delete invitations" on public.invitations;
create policy "Admins can delete invitations"
on public.invitations
for delete
to authenticated
using (
  (select public.is_admin())
);

-- ============================================================
-- 19. DASHBOARD AGGREGATES
-- security invoker so RLS limits users to their own comparisons
-- and administrators to the organization.
-- ============================================================

create or replace function public.dashboard_comparison_totals()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'comparisons', count(*),
    'fully_matched', coalesce(sum(fully_matched_count), 0),
    'mismatched', coalesce(sum(mismatched_count), 0),
    'missing_in_legacy', coalesce(sum(missing_in_legacy_count), 0),
    'missing_in_target', coalesce(sum(missing_in_target_count), 0),
    'mismatched_cells', coalesce(sum(mismatched_cells_count), 0)
  )
  from public.comparisons
  where status = 'completed';
$$;

grant execute on function public.dashboard_comparison_totals() to authenticated;

-- ============================================================
-- 20. GRANTS
-- RLS still applies to authenticated users.
-- ============================================================

grant select, update
on public.profiles
to authenticated;

grant select, insert, update, delete
on public.mapping_configs
to authenticated;

grant select, insert, update, delete
on public.comparisons
to authenticated;

grant select, insert, update, delete
on public.comparison_files
to authenticated;

grant select, insert, delete
on public.comparison_results
to authenticated;

grant select
on public.audit_logs
to authenticated;

grant select, insert, update, delete
on public.invitations
to authenticated;

-- Newer Supabase projects do not grant the service role access to
-- tables created in public. Server-side code (sign-in bootstrap,
-- invitations, audit logs, cleanup) uses the service role key.

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

alter default privileges in schema public
  grant all on tables to service_role;
alter default privileges in schema public
  grant all on sequences to service_role;
alter default privileges in schema public
  grant execute on functions to service_role;

-- ============================================================
-- END OF INITIAL SCHEMA
-- ============================================================
