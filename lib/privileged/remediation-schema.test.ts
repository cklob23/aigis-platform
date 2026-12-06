import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TIER_0_TEMPLATE_IDS } from '@/lib/privileged/tiers'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const DB = process.env.AIGIS_0011_TEST_DB ?? 'aigis_0011_test'
const TENANT = '00000000-0000-0000-0000-000000000010'
const HUB = '00000000-0000-0000-0000-000000000199'
const ROLE = '00000000-0000-0000-0000-000000000b21'
const ASG = '00000000-0000-0000-0000-000000000c21'
const REQUESTER = '00000000-0000-0000-0000-000000000011'
const APPROVER = '00000000-0000-0000-0000-000000000012'
const APPROVER_TWO = '00000000-0000-0000-0000-000000000013'
const ACTION = '00000000-0000-0000-0000-000000000e21'
const ACTION_BY_APPROVER = '00000000-0000-0000-0000-000000000e24'
const GUEST_ACTION = '00000000-0000-0000-0000-000000000901'

function psql(args: string[]) {
  const result = spawnSync('psql', ['-v', 'ON_ERROR_STOP=1', '-X', '-d', DB, ...args], { encoding: 'utf8' })
  if (result.status !== 0) {
    throw new Error(`psql ${args.join(' ')} failed:\n${result.stderr}\n${result.stdout}`)
  }
  return result.stdout
}

function apply(rel: string) {
  return psql(['-f', path.join(root, rel)])
}

function applyExpectFail(rel: string) {
  const result = spawnSync('psql', ['-v', 'ON_ERROR_STOP=1', '-X', '-d', DB, '-f', path.join(root, rel)], {
    encoding: 'utf8',
  })
  return `${result.stderr}\n${result.stdout}`
}

function scalar(sql: string) {
  return psql(['-t', '-A', '-c', sql]).trim()
}

function insertExpectFail(sql: string) {
  const result = spawnSync('psql', ['-v', 'ON_ERROR_STOP=1', '-X', '-d', DB, '-c', sql], { encoding: 'utf8' })
  expect(result.status).not.toBe(0)
  return `${result.stderr}\n${result.stdout}`
}

describe('0011 privileged remediation (local postgres)', () => {
  beforeAll(() => {
    const drop = spawnSync('dropdb', ['--if-exists', DB], { encoding: 'utf8' })
    if (drop.status !== 0) throw new Error(drop.stderr)
    const create = spawnSync('createdb', [DB], { encoding: 'utf8' })
    if (create.status !== 0) throw new Error(create.stderr)
    apply('supabase/migrations/0001_init.sql')
    apply('supabase/migrations/0002_external_identity_governance.sql')
    apply('supabase/migrations/0003_alert_rules_and_review_workflow.sql')
    apply('supabase/sql/0004_fixture.sql')
    apply('supabase/migrations/0004_identity_graph.sql')
    apply('supabase/sql/0005_fixture.sql')
    apply('supabase/migrations/0005_governance_fks.sql')
    apply('supabase/migrations/0006_owner_identity.sql')
    apply('supabase/sql/0007_precheck.sql')
    apply('supabase/migrations/0007_recommendation_explanations.sql')
    apply('supabase/sql/0008_precheck.sql')
    apply('supabase/migrations/0008_identity_first_governance.sql')
    apply('supabase/sql/0008a_precheck.sql')
    apply('supabase/migrations/0008a_fix_provision_governance_ids.sql')
    psql([
      '-c',
      `insert into identities (id, tenant_id, identity_class, display_name)
       values ('${HUB}', '${TENANT}', 'human_internal', 'Adele Admin');
       insert into users (id, email, display_name)
       values
         ('${REQUESTER}', 'analyst@test.example', 'Analyst'),
         ('${APPROVER}', 'ga@test.example', 'Global Admin'),
         ('${APPROVER_TWO}', 'aigis@test.example', 'AIGIS Admin');`,
    ])
    apply('supabase/sql/0009_precheck.sql')
    apply('supabase/migrations/0009_privileged_roles.sql')
    apply('supabase/sql/0010_precheck.sql')
    apply('supabase/migrations/0010_pim_eligibility.sql')
    psql([
      '-c',
      `insert into directory_roles (id, tenant_id, ms_role_id, template_id, display_name, is_built_in, ms_is_privileged, is_privileged, privilege_tier, tier_rule, tier_map_version)
       values (
         '${ROLE}', '${TENANT}', '${TIER_0_TEMPLATE_IDS['Global Administrator']}',
         '${TIER_0_TEMPLATE_IDS['Global Administrator']}', 'Global Administrator', true, true, true, 0, 't0_fixed', '2026-11-20.1'
       );
       insert into role_assignments (id, tenant_id, ms_assignment_id, directory_role_id, principal_identity_id, principal_ms_object_id)
       values ('${ASG}', '${TENANT}', 'asg-adele-ga', '${ROLE}', '${HUB}', '11111111-1111-1111-1111-111111111102');`,
    ])
  })

  afterAll(() => {
    spawnSync('dropdb', ['--if-exists', DB], { encoding: 'utf8' })
  })

  it('precheck, forward, postcheck: columns, trigger search_path, RLS, guest rows unchanged', () => {
    apply('supabase/sql/0011_precheck.sql')
    apply('supabase/migrations/0011_privileged_remediation.sql')
    const post = apply('supabase/sql/0011_postcheck.sql')
    expect(post).toMatch(/guest_remediations/)
    expect(scalar(`select subject_kind from remediation_actions where id = '${GUEST_ACTION}'`)).toBe('guest')
    expect(scalar(`select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'remediation_approvals'`)).toBe('t')
    expect(scalar(`select count(*) from pg_policies where tablename = 'remediation_approvals'`)).toBe('0')
    expect(scalar(`select proconfig::text from pg_proc where proname = 'remediation_approvals_not_requester'`)).toMatch(/search_path=public, pg_temp/)
    expect(scalar(`select pg_get_triggerdef(oid) from pg_trigger where tgname = 'remediation_approvals_not_requester' and not tgisinternal`)).toMatch(
      /BEFORE INSERT OR UPDATE OF approver_user_id, remediation_action_id/i,
    )
  })

  it('keeps guest inserts working without privileged columns', () => {
    psql([
      '-c',
      `insert into remediation_actions (id, tenant_id, guest_id, identity_id, action_type, status, reason)
       values ('00000000-0000-0000-0000-000000000e01', '${TENANT}', '00000000-0000-0000-0000-000000000101', null, 'disable_guest', 'pending', 'guest path')`,
    ])
    expect(scalar(`select subject_kind from remediation_actions where id = '00000000-0000-0000-0000-000000000e01'`)).toBe('guest')
  })

  it('requires role_assignment fields and two approvals for tier 0', () => {
    expect(insertExpectFail(
      `insert into remediation_actions (id, tenant_id, identity_id, action_type, status, subject_kind, change_type, tier, required_approvals)
       values ('${ACTION}', '${TENANT}', '${HUB}', 'convert_to_eligible', 'pending', 'role_assignment', 'convert_to_eligible', 0, 1)`,
    )).toMatch(/tier0_approvals|role_assignment_subject/)
    expect(insertExpectFail(
      `insert into remediation_actions (id, tenant_id, identity_id, action_type, status, subject_kind, required_approvals)
       values ('00000000-0000-0000-0000-000000000e22', '${TENANT}', '${HUB}', 'convert_to_eligible', 'pending', 'role_assignment', 2)`,
    )).toMatch(/role_assignment_subject/)
    psql([
      '-c',
      `insert into remediation_actions (
         id, tenant_id, identity_id, action_type, status, requested_by, reason, subject_kind,
         role_assignment_id, change_type, tier, required_approvals
       ) values (
         '${ACTION}', '${TENANT}', '${HUB}', 'convert_to_eligible', 'pending', '${REQUESTER}', 'standing GA',
         'role_assignment', '${ASG}', 'convert_to_eligible', 0, 2
       )`,
    ])
  })

  it('rejects an approval by the requester and a second row from the same approver', () => {
    expect(insertExpectFail(
      `insert into remediation_approvals (tenant_id, remediation_action_id, approver_user_id, approver_email, decision)
       values ('${TENANT}', '${ACTION}', '${REQUESTER}', 'analyst@test.example', 'approve')`,
    )).toMatch(/approver cannot be the requester/)
    psql([
      '-c',
      `insert into remediation_approvals (tenant_id, remediation_action_id, approver_user_id, approver_email, decision)
       values ('${TENANT}', '${ACTION}', '${APPROVER}', 'ga@test.example', 'approve')`,
    ])
    expect(insertExpectFail(
      `insert into remediation_approvals (tenant_id, remediation_action_id, approver_user_id, approver_email, decision)
       values ('${TENANT}', '${ACTION}', '${APPROVER}', 'ga@test.example', 'approve')`,
    )).toMatch(/action_approver_uidx|unique/)
    psql([
      '-c',
      `insert into remediation_approvals (tenant_id, remediation_action_id, approver_user_id, approver_email, decision)
       values ('${TENANT}', '${ACTION}', '${APPROVER_TWO}', 'aigis@test.example', 'approve')`,
    ])
    expect(scalar(`select count(*) from remediation_approvals where remediation_action_id = '${ACTION}'`)).toBe('2')
  })

  it('rejects updating an approval so the approver becomes the requester', () => {
    expect(insertExpectFail(
      `update remediation_approvals
       set approver_user_id = '${REQUESTER}'
       where remediation_action_id = '${ACTION}' and approver_user_id = '${APPROVER}'`,
    )).toMatch(/approver cannot be the requester/)
    expect(scalar(`select count(*) from remediation_approvals where remediation_action_id = '${ACTION}' and approver_user_id = '${REQUESTER}'`)).toBe('0')
  })

  it('rejects moving an approval onto a request the approver authored', () => {
    psql([
      '-c',
      `insert into remediation_actions (
         id, tenant_id, identity_id, action_type, status, requested_by, reason, subject_kind,
         role_assignment_id, change_type, tier, required_approvals
       ) values (
         '${ACTION_BY_APPROVER}', '${TENANT}', '${HUB}', 'convert_to_eligible', 'pending', '${APPROVER}', 'approver own request',
         'role_assignment', '${ASG}', 'convert_to_eligible', 0, 2
       )`,
    ])
    expect(insertExpectFail(
      `update remediation_approvals
       set remediation_action_id = '${ACTION_BY_APPROVER}'
       where remediation_action_id = '${ACTION}' and approver_user_id = '${APPROVER}'`,
    )).toMatch(/approver cannot be the requester/)
    expect(scalar(`select count(*) from remediation_approvals where remediation_action_id = '${ACTION_BY_APPROVER}'`)).toBe('0')
    expect(scalar(`select count(*) from remediation_approvals where remediation_action_id = '${ACTION}' and approver_user_id = '${APPROVER}'`)).toBe('1')
  })

  it('rollback gate blocks while privileged rows exist, then succeeds after delete', () => {
    const blocked = applyExpectFail('supabase/sql/0011_rollback.sql')
    expect(blocked).toMatch(/privileged remediation_actions rows exist/)
    expect(blocked).toMatch(/Delete those role_assignment rows first/)
    expect(scalar(`select count(*) from information_schema.columns where table_name = 'remediation_actions' and column_name = 'subject_kind'`)).toBe('1')
    psql(['-c', `delete from remediation_actions where subject_kind = 'role_assignment'`])
    apply('supabase/sql/0011_rollback.sql')
    expect(scalar(`select count(*) from information_schema.columns where table_name = 'remediation_actions' and column_name = 'subject_kind'`)).toBe('0')
    expect(scalar(`select count(*) from pg_tables where tablename = 'remediation_approvals'`)).toBe('0')
    expect(scalar(`select count(*) from remediation_actions where id = '${GUEST_ACTION}'`)).toBe('1')
    apply('supabase/sql/0011_precheck.sql')
  })
})
