import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { demoStaff } from '../../src/data/demo_staff';
import { expectOk, freePort, healthy, newSecrets, ownSettings, PASSWORD, startApp, User, type RunningApp } from '../kit/app';
import { startCleanup } from '../kit/cleanup';
import { createDatabase, type TestDatabase } from '../kit/database';

const PROJECTS = [
  'Claims Portal Upgrade', 'Clinic Operations Rollout', 'Consulting Methods', 'Grid Reporting Phase Two', 'Metering Platform Proposal', 'Patient Intake Redesign',
  'Regional Hub Integration', 'Route Planning Assessment',
];

/** `pnpm dev` on an empty database: who tries HotPSA sees a company at work. */
describe('the demo of `pnpm dev`', () => {
  const cleanup = startCleanup();
  let database: TestDatabase;
  let home: string;
  let origin: string;
  let server: ChildProcess;
  let log = '';
  const secrets = newSecrets();

  /** Starts it as `pnpm dev` does, and answers once the rows are loaded and the demo people have submitted their weeks. */
  const start = async () => {
    log = '';
    origin = `http://localhost:${await freePort()}`;
    const port = new URL(origin).port;
    server = spawn('node_modules/.bin/objectstack', ['dev', '--no-watch', '--port', port, '--admin-password', PASSWORD, '--log-level', 'info'], {
      detached: true, // a process group of its own, so that stopping it leaves no child behind
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...ownSettings(), ...secrets, OS_HOME: home, OS_BASE_URL: origin, OS_DATABASE_URL: database.url, OS_AUTH_RATE_LIMIT_MAX: '1000' },
    });
    cleanup.add('processGroup', server.pid!);
    for (const stream of [server.stdout!, server.stderr!]) stream.on('data', (chunk) => (log += chunk));
    await healthy(origin, server, () => log);
    for (const deadline = Date.now() + 120_000; !log.includes('The demo weeks '); await new Promise((done) => setTimeout(done, 300))) {
      if (Date.now() > deadline) throw new Error(`The demo data did not come in:\n${log.slice(-5_000)}`);
    }
  };
  const stop = async () => {
    const ended = new Promise((done) => server.once('exit', done));
    process.kill(-server.pid!, 'SIGTERM');
    await ended;
  };
  /** Somebody of the demo, or the development administrator, signed in with the one password that the start was given. */
  const signIn = async (name: string) => {
    const email = demoStaff.find((one) => one.name === name)?.email ?? 'admin@objectos.ai';
    const answer = expectOk(await new User(origin, email, PASSWORD).call('POST', '/auth/sign-in/email', { email, password: PASSWORD }), `sign in as ${name}`);
    return { id: answer.data.user.id as string, user: new User(origin, email, PASSWORD, answer.data.token) };
  };
  const list = async (user: User, object: string, filter = ''): Promise<any[]> =>
    expectOk(await user.call('GET', `/data/${object}?limit=1000${filter && `&$filter=${encodeURIComponent(filter)}`}`), `read ${object}`).data.records;
  const inbox = async ({ user, id }: { user: User; id: string }): Promise<any[]> =>
    expectOk(await user.call('GET', `/approvals/requests?status=pending&approverId=${id}`), 'read the Inbox').data;
  const costOf = async (name: string) =>
    Number((await database.query<{ cost: string }>(`select actual_labor_cost as cost from psa_project_cost where name = '${name}'`))[0].cost);
  const counted = async () => {
    const tables = ['sys_user', 'sys_user_position', 'psa_person', 'psa_customer', 'psa_contact', 'psa_rate_card', 'psa_project', 'psa_project_job', 'psa_job_cost', 'psa_project_member', 'psa_timesheet', 'psa_time_entry', 'sys_approval_request', 'sys_approval_action'];
    const [row] = await database.query<Record<string, string>>(`select ${tables.map((name) => `(select count(*) from ${name}) as ${name}`).join(', ')}`);
    return Object.fromEntries(Object.entries(row).map(([name, count]) => [name, Number(count)]));
  };

  beforeAll(async () => {
    home = await mkdtemp(join(tmpdir(), 'hotpsa-test-'));
    cleanup.add('directory', home);
    database = await createDatabase(cleanup);
    await start();
  }, 300_000);
  afterAll(() => cleanup.run());

  test('loads every row, and the app works out the totals', async () => {
    expect(log).toContain('The demo weeks are in.');
    expect(log).not.toMatch(/\[SeedLoader\] Cannot|dropped record|Failed to load plugin/);
    // Nine users: the eight of the demo and the administrator.
    expect(await counted()).toMatchObject({
      sys_user: 9, psa_person: 8, psa_customer: 4, psa_contact: 4, psa_rate_card: 5, psa_project: 8, psa_project_job: 13, psa_job_cost: 13, psa_project_member: 26, psa_timesheet: 140, psa_time_entry: 503,
    });
    expect(await database.query('select name, status from psa_project order by name')).toEqual(
      ['active', 'active', 'active', 'draft', 'active', 'on_hold', 'active', 'completed'].map((status, i) => ({ name: PROJECTS[i], status })),
    );
    expect(await database.query('select status, count(*)::int as weeks from psa_timesheet group by status order by status')).toEqual([
      { status: 'approved', weeks: 119 }, { status: 'draft', weeks: 14 }, { status: 'rejected', weeks: 1 }, { status: 'submitted', weeks: 6 },
    ]);
    // Route Planning Assessment, by hand from `src/data/company.seed.ts`:
    //   Marcus 20 + 20 + 16 +  9 =  65 h, at 110 an hour                 7,150, billed at 200 an hour                  13,000
    //   Elena  36 + 36 + 35 + 15 = 122 h, the same job                  13,420                                       24,400
    //   Tom    16 + 14 + 15 +  7 =  52 h at 65                            3,380                  at 130               6,760
    //   Yuki   13 + 14 + 14 +  7 =  48 h at 65                            3,120                  at 130               6,240
    //                              287 h                                 27,070                                      50,400
    const [route] = await database.query(`
      select (select sum(total_hours) from psa_timesheet where psa_project = p.id)::float as hours, c.actual_labor_cost::float as cost, billable_labor_amount::float as bill
      from psa_project p join psa_project_cost c on c.psa_project = p.id where p.name = 'Route Planning Assessment'`);
    expect(route).toEqual({ hours: 287, cost: 27070, bill: 50400 });
    // Each project has one record of cost, which belongs to nobody.
    expect(await database.query('select count(distinct psa_project)::int as projects, count(*)::int as costs, count(owner_id)::int as owned from psa_project_cost')).toEqual([{ projects: 8, costs: 8, owned: 0 }]);
    // Clinic Operations Rollout, its approved weeks: Priya and Anna 231 h at 170 = 39,270, Tom and Yuki 296 h at 130 = 38,480.
    const [clinic] = await database.query(`select billable_labor_amount::float as bill from psa_project where name = 'Clinic Operations Rollout'`);
    expect(clinic).toEqual({ bill: 77750 });
  });

  test('shows a company that works by the rules of the app', async () => {
    // Every active project has a manager and two to four others.
    const teams = await database.query<{ others: number }>(`
      select (select count(*)::int from psa_project_member m where m.psa_project = p.id and m.person <> p.project_manager) as others
      from psa_project p where status = 'active' and project_manager is not null`);
    expect(teams).toHaveLength(5);
    for (const { others } of teams) expect([2, 3, 4]).toContain(others);
    // Whoever books has a job, and is not alone on it: its cost would tell what they cost.
    expect(await database.query(`select person_name from psa_project_member m where psa_project_job is null and exists (select 1 from psa_timesheet t where t.psa_project = m.psa_project)`)).toEqual([]);
    expect(await database.query('select psa_project_job from psa_project_member where psa_project_job is not null group by psa_project_job having count(*) < 2')).toEqual([]);
    // Eight weeks and this one, each from a Monday to a Sunday, and no hours on a day to come.
    const [weeks] = await database.query(`
      select count(distinct period_start)::int as weeks, bool_and(extract(isodow from period_start) = 1 and period_end::date - period_start::date = 6) as whole,
        (select count(*)::int from psa_time_entry where entry_date::date > current_date) as ahead, max(period_end::date) >= current_date as now
      from psa_timesheet`);
    expect(weeks).toEqual({ weeks: 9, whole: true, ahead: 0, now: true });
    // An approver is the manager of the project, and nobody is their own.
    expect(await database.query(`
      select t.id from psa_timesheet t join psa_project p on p.id = t.psa_project
      where t.status <> 'draft' and t.approver is distinct from nullif(p.project_manager, t.owner_id)`)).toEqual([]);
    // One project costs more than it brings, one hardly anything yet.
    const shares = await database.query<{ share: number }>('select (actual_labor_cost / planned_revenue)::float as share from psa_project p join psa_project_cost c on c.psa_project = p.id where status = \'active\' and planned_revenue > 0 order by 1');
    expect(shares[0].share).toBeLessThan(0.1);
    expect(shares.at(-1)!.share).toBeGreaterThan(1);
  });

  test('has something for the administrator and for each position', async () => {
    const { user: admin } = await signIn('administrator');
    for (const [object, rows] of [['psa_person', 8], ['psa_project_member', 26], ['psa_project', 8]] as const) expect(await list(admin, object), object).toHaveLength(rows);
    // Also prices, cost and margin, through Finance.
    expect(await database.query("select position from sys_user_position p join sys_user u on u.id = p.user_id where u.email = 'admin@objectos.ai' and position like 'psa%'")).toEqual([{ position: 'psa_finance' }]);
    expect((await list(admin, 'psa_project')).find((one) => one.name === 'Route Planning Assessment')).toMatchObject({ billable_labor_amount: 50400 });
    expect((await list(admin, 'psa_project_cost')).find((one) => one.name === 'Route Planning Assessment')).toMatchObject({ actual_labor_cost: 27070 });

    for (const { name } of demoStaff) {
      const { user, id } = await signIn(name);
      expect((await list(user, 'psa_project')).length, `projects of ${name}`).toBeGreaterThan(0);
      expect((await list(user, 'psa_timesheet')).filter((one) => one.owner_id === id).length, `timesheets of ${name}`).toBeGreaterThan(0);
    }
    const waiting = async (name: string) => (await inbox(await signIn(name))).map((one) => one.record_id).sort();
    expect(await waiting('Priya Raman')).toEqual(['demo_waits_clinic_anna_1', 'demo_waits_clinic_tom_1', 'demo_waits_practice_farah_1']);
    expect(await waiting('Marcus Feld')).toEqual(['demo_waits_claims_elena_1', 'demo_waits_claims_tom_1']);
    expect(await waiting('Greta Holm')).toEqual(['demo_waits_clinic_priya_1']);
    expect(await waiting('Anna Lindqvist')).toEqual([]);

    const rejected = await database.query(`
      select s.name as by, a.comment from sys_approval_action a join sys_user s on s.id = a.actor_id
      where a.action = 'reject' and a.record_id = 'demo_rejected_clinic_yuki_2'`);
    expect(rejected).toEqual([{ by: 'Priya Raman', comment: expect.stringContaining('Thursday') }]);
  });

  test('a project manager approves a week that waits, and a second start adds and changes nothing', async () => {
    expect(await costOf('Clinic Operations Rollout')).toBe(38875);
    const priya = await signIn('Priya Raman');
    const request = (await inbox(priya)).find((one) => one.record_id === 'demo_waits_clinic_tom_1');
    expectOk(await priya.user.call('POST', `/approvals/requests/${request.id}/approve`, {}), 'approve');
    // Tom's 5 + 4 + 5 + 5 + 2.5 = 21.5 hours at 65 are 1,397.50 more.
    await expect.poll(() => costOf('Clinic Operations Rollout')).toBe(40272.5);

    // What people do with the demo stays: a rejected week that is opened again, a waiting one that is recalled, an entry that is deleted.
    const yuki = await signIn('Yuki Sato');
    expectOk(await yuki.user.call('PATCH', '/data/psa_timesheet/demo_rejected_clinic_yuki_2', { status: 'draft' }), 'open again');
    expectOk(await yuki.user.call('DELETE', '/data/psa_time_entry/demo_rejected_clinic_yuki_2_1'), 'delete an entry');
    const anna = await signIn('Anna Lindqvist');
    const [hers] = await database.query<{ id: string }>(`select id from sys_approval_request where record_id = 'demo_waits_clinic_anna_1'`);
    expectOk(await anna.user.call('POST', `/approvals/requests/${hers.id}/recall`, {}), 'recall');
    const states = () => database.query('select id, status, approver, period_start, total_hours from psa_timesheet order by id');
    await expect.poll(async () => (await database.query(`select status from psa_timesheet where id = 'demo_waits_clinic_anna_1'`))[0]).toEqual({ status: 'draft' });
    const [rows, weeks] = [await counted(), await states()];

    await stop();
    await start();
    expect(log).toMatch(/Seed loading complete \{"inserted":0,"updated":0,/);
    expect(await counted()).toEqual(rows);
    expect(await states()).toEqual(weeks);
  });
});

/** As on the marketplace: what is built holds no demo accounts, so it brings the projects without people. */
describe.each([
  ['in production', {}, ''],
  ['on a staging server', { NODE_ENV: 'staging' }, '[SeedLoader] Cannot determine the runtime environment'], // a name the platform does not know: there it loads rows of every `env`
])('the built app, without demo accounts, %s', (_, settings: Record<string, string>, unknownName) => {
  let app: RunningApp;
  beforeAll(async () => {
    app = await startApp('objectstack.config.ts', { settings });
  });
  afterAll(() => app?.stop());

  test('loads its sample data without an error, and nothing that names a person', async () => {
    const [rows] = await app.database.query(`
      select (select count(*)::int from sys_user) as users, (select count(*)::int from psa_person) as people, (select count(*)::int from psa_project_member) as staffing,
        (select count(*)::int from psa_timesheet) as weeks, (select count(*)::int from psa_time_entry) as entries,
        (select count(*)::int from psa_project) as projects, (select count(*)::int from psa_customer) as customers, (select count(*)::int from psa_rate_card) as cards`);
    expect(rows).toEqual({ users: 1, people: 0, staffing: 0, weeks: 0, entries: 0, projects: 4, customers: 3, cards: 5 });
    const log = app.serverLog().replaceAll(unknownName, '');
    expect(log).not.toMatch(/\[Seeder\].*(dropped|error)|\[SeedLoader\] Cannot|demo weeks/i);
  });
});
