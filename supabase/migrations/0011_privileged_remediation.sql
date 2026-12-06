-- AIGIS Phase 2 PR 9: privileged remediation
--
-- Owner applies this file to production after 0009 (role_assignments).
-- Do not run it from CI or an agent against a remote database. No snapshot:
-- a single BEGIN/COMMIT transaction; any failed gate RAISE EXCEPTION rolls
-- the whole file back.
--
-- Extends remediation_actions for role-assignment subjects (request,
-- 1 or 2 approvals, mark change made, later scan verification). Adds
-- remediation_approvals with a trigger that rejects the requester as an
-- approver. Deny-all RLS, 0 policies. Does not call Graph, does not change
-- guest remediation rows (they stay subject_kind = 'guest'), and does not
-- execute access changes.
--
-- Companion scripts:
--   supabase/sql/0011_precheck.sql
--   supabase/sql/0011_postcheck.sql
--   supabase/sql/0011_rollback.sql
--
-- Run order for the owner:
--   1. supabase/sql/0011_precheck.sql
--   2. supabase/migrations/0011_privileged_remediation.sql
--   3. supabase/sql/0011_postcheck.sql
-- Rollback: supabase/sql/0011_rollback.sql, then the precheck.
-- Abort-on-fail: every gate uses RAISE EXCEPTION (run with psql -v ON_ERROR_STOP=1).

BEGIN;

do $$
begin
  if not exists (
    select 1 from pg_tables
    where schemaname = 'public' and tablename = 'role_assignments'
  ) then
    raise exception '0011 failed: role_assignments missing (apply 0009 first)';
  end if;

  if not exists (
    select 1 from pg_tables
    where schemaname = 'public' and tablename = 'remediation_actions'
  ) then
    raise exception '0011 failed: remediation_actions missing';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'remediation_actions' and column_name = 'subject_kind'
  ) then
    raise exception '0011 failed: remediation_actions.subject_kind already exists. If 0011 already applied, run 0011_postcheck.sql or 0011_rollback.sql first.';
  end if;

  if exists (
    select 1 from pg_tables
    where schemaname = 'public' and tablename = 'remediation_approvals'
  ) then
    raise exception '0011 failed: remediation_approvals already exists';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Privileged columns on remediation_actions
-- Guest rows keep working: subject_kind defaults to 'guest'.
-- Privileged status values (comment only; status stays unconstrained text):
--   pending | approved | change_marked | verified | declined | cancelled
-- Guest status values are unchanged:
--   pending | approved | executing | completed | failed | cancelled
-- ---------------------------------------------------------------------------
alter table remediation_actions
  add column subject_kind text not null default 'guest';

alter table remediation_actions
  add column role_assignment_id uuid;

alter table remediation_actions
  add column change_type text;

alter table remediation_actions
  add column tier smallint;

alter table remediation_actions
  add column required_approvals smallint not null default 1;

alter table remediation_actions
  add column source_review_item_id uuid;

alter table remediation_actions
  add column change_marked_at timestamptz;

alter table remediation_actions
  add column change_marked_by uuid;

alter table remediation_actions
  add column verification_status text;

alter table remediation_actions
  add column verified_at timestamptz;

alter table remediation_actions
  add column verified_scan_job_id uuid;

alter table remediation_actions
  add column last_checked_scan_job_id uuid;

alter table remediation_actions
  add constraint remediation_actions_subject_kind_chk
  check (subject_kind in ('guest', 'role_assignment'));

alter table remediation_actions
  add constraint remediation_actions_change_type_chk
  check (
    change_type is null
    or change_type in (
      'convert_to_eligible',
      'reduce_scope',
      'move_to_dedicated_admin',
      'remove_assignment'
    )
  );

alter table remediation_actions
  add constraint remediation_actions_tier_chk
  check (tier is null or tier in (0, 1, 2));

alter table remediation_actions
  add constraint remediation_actions_required_approvals_chk
  check (required_approvals in (1, 2));

alter table remediation_actions
  add constraint remediation_actions_verification_status_chk
  check (
    verification_status is null
    or verification_status in ('pending', 'verified', 'not_seen')
  );

alter table remediation_actions
  add constraint remediation_actions_role_assignment_subject_chk
  check (
    subject_kind <> 'role_assignment'
    or (
      role_assignment_id is not null
      and change_type is not null
      and identity_id is not null
      and tier is not null
    )
  );

alter table remediation_actions
  add constraint remediation_actions_tier0_approvals_chk
  check (tier is distinct from 0 or required_approvals = 2);

alter table remediation_actions
  add constraint remediation_actions_role_assignment_id_fkey
  foreign key (role_assignment_id) references role_assignments(id) on delete restrict;

alter table remediation_actions
  add constraint remediation_actions_source_review_item_id_fkey
  foreign key (source_review_item_id) references review_items(id) on delete set null;

alter table remediation_actions
  add constraint remediation_actions_change_marked_by_fkey
  foreign key (change_marked_by) references users(id) on delete set null;

alter table remediation_actions
  add constraint remediation_actions_verified_scan_job_id_fkey
  foreign key (verified_scan_job_id) references scan_jobs(id) on delete set null;

create index remediation_actions_tenant_subject_status_idx
  on remediation_actions (tenant_id, subject_kind, status);

create index remediation_actions_tenant_role_assignment_idx
  on remediation_actions (tenant_id, role_assignment_id);

comment on column remediation_actions.subject_kind is
  'guest for existing guest remediations. role_assignment for privileged change requests.';
comment on column remediation_actions.change_type is
  'Privileged change: convert_to_eligible, reduce_scope, move_to_dedicated_admin, remove_assignment. Null for guest rows.';
comment on column remediation_actions.required_approvals is
  '1 for Tier 1/2. 2 for Tier 0. Enforced with remediation_actions_tier0_approvals_chk.';
comment on column remediation_actions.status is
  'Guest: pending | approved | executing | completed | failed | cancelled. Privileged: pending | approved | change_marked | verified | declined | cancelled. AIGIS never writes to Entra for privileged rows.';
comment on column remediation_actions.verification_status is
  'Set when a human marks the Entra change made. Scan verification is a later PR.';

-- ---------------------------------------------------------------------------
-- 2. One row per approver. Unique per (action, user). Requester is rejected.
-- ---------------------------------------------------------------------------
create table remediation_approvals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  remediation_action_id uuid not null references remediation_actions(id) on delete cascade,
  approver_user_id uuid not null references users(id),
  approver_email text,
  decision text not null,
  note text,
  created_at timestamptz not null default now(),
  constraint remediation_approvals_action_approver_uidx unique (remediation_action_id, approver_user_id)
);

alter table remediation_approvals
  add constraint remediation_approvals_decision_chk
  check (decision in ('approve', 'decline'));

create index remediation_approvals_tenant_action_idx
  on remediation_approvals (tenant_id, remediation_action_id);

comment on table remediation_approvals is
  'One approval or decline per administrator per privileged request. The requester cannot insert or update a row as approver.';

create or replace function remediation_approvals_not_requester()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  requester uuid;
begin
  select requested_by into requester
  from remediation_actions
  where id = new.remediation_action_id;
  if requester is not null and new.approver_user_id = requester then
    raise exception 'approver cannot be the requester';
  end if;
  return new;
end;
$$;

create trigger remediation_approvals_not_requester
  before insert or update of approver_user_id, remediation_action_id on remediation_approvals
  for each row
  execute function remediation_approvals_not_requester();

alter table remediation_approvals enable row level security;

do $$
declare
  rls boolean;
  pol bigint;
  guest_kind bigint;
  privileged_kind bigint;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'remediation_actions' and column_name = 'subject_kind'
  ) then
    raise exception '0011 failed: remediation_actions.subject_kind missing after alter';
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'remediation_actions_tier0_approvals_chk'
  ) then
    raise exception '0011 failed: remediation_actions_tier0_approvals_chk missing';
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'remediation_actions_role_assignment_subject_chk'
  ) then
    raise exception '0011 failed: remediation_actions_role_assignment_subject_chk missing';
  end if;

  select count(*) into guest_kind from remediation_actions where subject_kind = 'guest';
  select count(*) into privileged_kind from remediation_actions where subject_kind = 'role_assignment';
  if privileged_kind <> 0 then
    raise exception '0011 failed: role_assignment remediation rows = % (expected 0 on apply)', privileged_kind;
  end if;
  if guest_kind <> (select count(*) from remediation_actions) then
    raise exception '0011 failed: not every existing remediation_actions row is subject_kind = guest';
  end if;

  select c.relrowsecurity into rls
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'remediation_approvals';
  if rls is not true then
    raise exception '0011 failed: remediation_approvals RLS is off';
  end if;

  select count(*) into pol from pg_policies where schemaname = 'public' and tablename = 'remediation_approvals';
  if pol <> 0 then
    raise exception '0011 failed: remediation_approvals policies = % (expected 0)', pol;
  end if;
end $$;

COMMIT;
