-- AIGIS 0011 post-check. Run after supabase/migrations/0011_privileged_remediation.sql
-- commits. Owner-run only.
-- Abort-on-fail: every gate uses RAISE EXCEPTION (run with psql -v ON_ERROR_STOP=1).
--
-- Gates:
--   new columns and checks exist and are validated
--   existing rows are subject_kind = guest
--   trigger exists with search_path = public, pg_temp
--   trigger fires BEFORE INSERT OR UPDATE (approver_user_id, remediation_action_id)
--   remediation_approvals RLS on, 0 policies, 0 rows
--   indexes valid

do $$
declare
  rls boolean;
  pol bigint;
  idx text;
  idx_valid boolean;
  col text;
  con text;
  convalidated boolean;
  proconfig text[];
  trigdef text;
  guest_kind bigint;
  privileged_kind bigint;
begin
  foreach col in array array[
    'subject_kind',
    'role_assignment_id',
    'change_type',
    'tier',
    'required_approvals',
    'source_review_item_id',
    'change_marked_at',
    'change_marked_by',
    'verification_status',
    'verified_at',
    'verified_scan_job_id',
    'last_checked_scan_job_id'
  ]
  loop
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'remediation_actions' and column_name = col
    ) then
      raise exception '0011 postcheck failed: remediation_actions.% missing', col;
    end if;
  end loop;

  foreach con in array array[
    'remediation_actions_subject_kind_chk',
    'remediation_actions_change_type_chk',
    'remediation_actions_tier_chk',
    'remediation_actions_required_approvals_chk',
    'remediation_actions_verification_status_chk',
    'remediation_actions_role_assignment_subject_chk',
    'remediation_actions_tier0_approvals_chk'
  ]
  loop
    select c.convalidated into convalidated
    from pg_constraint c
    where c.conname = con;
    if convalidated is not true then
      raise exception '0011 postcheck failed: % missing or not validated', con;
    end if;
  end loop;

  if not exists (
    select 1 from pg_constraint
    where conname = 'remediation_actions_role_assignment_id_fkey' and contype = 'f'
  ) then
    raise exception '0011 postcheck failed: remediation_actions.role_assignment_id FK missing';
  end if;

  select count(*) into guest_kind from remediation_actions where subject_kind = 'guest';
  select count(*) into privileged_kind from remediation_actions where subject_kind = 'role_assignment';
  if privileged_kind <> 0 then
    raise exception '0011 postcheck failed: role_assignment rows = % (expected 0 right after apply)', privileged_kind;
  end if;
  if guest_kind <> (select count(*) from remediation_actions) then
    raise exception '0011 postcheck failed: existing rows are not all subject_kind = guest';
  end if;

  select pg_get_triggerdef(t.oid) into trigdef
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = 'remediation_approvals'
    and t.tgname = 'remediation_approvals_not_requester'
    and t.tgisinternal = false;
  if trigdef is null then
    raise exception '0011 postcheck failed: remediation_approvals_not_requester trigger missing';
  end if;
  if trigdef !~* 'BEFORE INSERT OR UPDATE'
     or trigdef !~* 'approver_user_id'
     or trigdef !~* 'remediation_action_id' then
    raise exception '0011 postcheck failed: remediation_approvals_not_requester must be BEFORE INSERT OR UPDATE OF approver_user_id, remediation_action_id, got %', trigdef;
  end if;

  select p.proconfig into proconfig
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'remediation_approvals_not_requester';
  if proconfig is null or not ('search_path=public, pg_temp' = any (proconfig)) then
    raise exception '0011 postcheck failed: remediation_approvals_not_requester search_path is %', proconfig;
  end if;

  if not exists (
    select 1 from pg_tables where schemaname = 'public' and tablename = 'remediation_approvals'
  ) then
    raise exception '0011 postcheck failed: remediation_approvals missing';
  end if;

  select c.relrowsecurity into rls
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'remediation_approvals';
  if rls is not true then
    raise exception '0011 postcheck failed: remediation_approvals RLS is off';
  end if;

  select count(*) into pol from pg_policies where schemaname = 'public' and tablename = 'remediation_approvals';
  if pol <> 0 then
    raise exception '0011 postcheck failed: remediation_approvals policies = % (expected 0)', pol;
  end if;

  if (select count(*) from remediation_approvals) <> 0 then
    raise exception '0011 postcheck failed: remediation_approvals has rows right after apply';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'remediation_approvals_action_approver_uidx'
  ) then
    raise exception '0011 postcheck failed: unique (remediation_action_id, approver_user_id) missing';
  end if;

  foreach idx in array array[
    'remediation_actions_tenant_subject_status_idx',
    'remediation_actions_tenant_role_assignment_idx',
    'remediation_approvals_tenant_action_idx'
  ]
  loop
    select i.indisvalid into idx_valid
    from pg_index i
    join pg_class c on c.oid = i.indexrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = idx;
    if idx_valid is not true then
      raise exception '0011 postcheck failed: index % missing or not valid', idx;
    end if;
  end loop;
end $$;

select
  (select count(*) from remediation_actions) as remediation_actions,
  (select count(*) from remediation_actions where subject_kind = 'guest') as guest_remediations,
  (select count(*) from remediation_approvals) as remediation_approvals,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'remediation_approvals') as rls_policies;
