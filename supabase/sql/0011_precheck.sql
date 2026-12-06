-- AIGIS 0011 precheck. Run against the post-0009 schema before applying
-- supabase/migrations/0011_privileged_remediation.sql.
-- Owner-run only. Does not write.
-- Abort-on-fail: every gate uses RAISE EXCEPTION (run with psql -v ON_ERROR_STOP=1).

do $$
begin
  if not exists (
    select 1 from pg_tables
    where schemaname = 'public' and tablename = 'role_assignments'
  ) then
    raise exception '0011 precheck failed: role_assignments missing (apply 0009 first)';
  end if;

  if not exists (
    select 1 from pg_tables
    where schemaname = 'public' and tablename = 'remediation_actions'
  ) then
    raise exception '0011 precheck failed: remediation_actions missing';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'remediation_actions' and column_name = 'subject_kind'
  ) then
    raise exception '0011 precheck failed: remediation_actions.subject_kind already exists. If 0011 already applied, run 0011_postcheck.sql or 0011_rollback.sql first.';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'remediation_actions' and column_name = 'role_assignment_id'
  ) then
    raise exception '0011 precheck failed: remediation_actions.role_assignment_id already exists';
  end if;

  if exists (
    select 1 from pg_tables
    where schemaname = 'public' and tablename = 'remediation_approvals'
  ) then
    raise exception '0011 precheck failed: remediation_approvals already exists';
  end if;
end $$;

select
  (select count(*) from remediation_actions) as remediation_actions,
  (select count(*) from role_assignments) as role_assignments;
