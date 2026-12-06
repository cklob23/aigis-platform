-- AIGIS 0011 rollback. Drops remediation_approvals and the privileged
-- columns on remediation_actions. Does not drop remediation_actions
-- (0001 owns that table) and does not touch guest remediations.
--
-- Not part of the supabase migration chain. Owner-run only. Single
-- transaction: a failure leaves the catalog as it was.
--
-- Rollback gates on remediation_actions.subject_kind = 'role_assignment'
-- rows. That is intended: those are privileged requests and must be
-- deleted first (their remediation_approvals cascade). Guest rows
-- (subject_kind = 'guest') may stay. If any role_assignment row exists,
-- this file raises and does not alter the catalog. After this file: run
-- supabase/sql/0011_precheck.sql to confirm the post-0009/0010 shape is back.

-- Abort-on-fail: every gate uses RAISE EXCEPTION (run with psql -v ON_ERROR_STOP=1).

BEGIN;

do $$
declare
  privileged_kind bigint;
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'remediation_actions' and column_name = 'subject_kind'
  ) then
    select count(*) into privileged_kind
    from remediation_actions
    where subject_kind = 'role_assignment';
    if privileged_kind <> 0 then
      raise exception '0011 rollback failed: % privileged remediation_actions rows exist. Delete those role_assignment rows first (remediation_approvals cascade). Guest rows may stay.', privileged_kind;
    end if;
  end if;
end $$;

drop trigger if exists remediation_approvals_not_requester on remediation_approvals;
drop function if exists remediation_approvals_not_requester();

drop table if exists remediation_approvals;

drop index if exists remediation_actions_tenant_subject_status_idx;
drop index if exists remediation_actions_tenant_role_assignment_idx;

alter table if exists remediation_actions drop constraint if exists remediation_actions_verified_scan_job_id_fkey;
alter table if exists remediation_actions drop constraint if exists remediation_actions_change_marked_by_fkey;
alter table if exists remediation_actions drop constraint if exists remediation_actions_source_review_item_id_fkey;
alter table if exists remediation_actions drop constraint if exists remediation_actions_role_assignment_id_fkey;
alter table if exists remediation_actions drop constraint if exists remediation_actions_tier0_approvals_chk;
alter table if exists remediation_actions drop constraint if exists remediation_actions_role_assignment_subject_chk;
alter table if exists remediation_actions drop constraint if exists remediation_actions_verification_status_chk;
alter table if exists remediation_actions drop constraint if exists remediation_actions_required_approvals_chk;
alter table if exists remediation_actions drop constraint if exists remediation_actions_tier_chk;
alter table if exists remediation_actions drop constraint if exists remediation_actions_change_type_chk;
alter table if exists remediation_actions drop constraint if exists remediation_actions_subject_kind_chk;

alter table if exists remediation_actions drop column if exists last_checked_scan_job_id;
alter table if exists remediation_actions drop column if exists verified_scan_job_id;
alter table if exists remediation_actions drop column if exists verified_at;
alter table if exists remediation_actions drop column if exists verification_status;
alter table if exists remediation_actions drop column if exists change_marked_by;
alter table if exists remediation_actions drop column if exists change_marked_at;
alter table if exists remediation_actions drop column if exists source_review_item_id;
alter table if exists remediation_actions drop column if exists required_approvals;
alter table if exists remediation_actions drop column if exists tier;
alter table if exists remediation_actions drop column if exists change_type;
alter table if exists remediation_actions drop column if exists role_assignment_id;
alter table if exists remediation_actions drop column if exists subject_kind;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'remediation_actions' and column_name = 'status'
  ) then
    execute $c$comment on column remediation_actions.status is null$c$;
  end if;
end $$;

COMMIT;
