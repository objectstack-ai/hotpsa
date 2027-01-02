// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { afterAll, beforeAll, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp } from '../kit/app';
import { addJob, people, putOnJob, rateCard, staffedProject, type Person } from '../kit/people';

/** What several people do to the jobs of a project in the same moment. What each test wants is true in whatever order they come. */
type Row = Record<string, any>;
let app: RunningApp;
let manager: Person;
let next: Person;
let lead: Person;
let team: Person[];
let customer: string;
let card: string;
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  [manager, next] = await people(app, 2, 'psa_project_manager');
  [lead] = await people(app, 1, 'psa_delivery_lead');
  team = await people(app, 6, 'psa_team_member');
  customer = (await manager.user.create('psa_customer', { name: 'Harbor' })).id;
  card = (await rateCard(app, 'Hourly')).id;
});
afterAll(() => app?.stop());

const patch = (person: Person, object: string, id: string, values: Row) => person.user.call('PATCH', `/data/${object}/${id}`, values);
const book = (person: Person, project: string, day: string, more: Row = {}) => person.user.call('POST', '/data/psa_time_entry', { psa_project: project, entry_date: day, hours: 1, ...more });
const mondays = (from: string, count: number) => Array.from({ length: count }, (_, week) => new Date(Date.parse(from) + week * 7 * 86_400_000).toISOString().slice(0, 10));
const refusals = (answers: Answer[]) => answers.filter((answer) => !answer.ok).map((answer) => `${answer.status} ${answer.code} ${answer.message}`);
const rowOf = async (object: string, id: string) => (await app.database.query<Row>(`select * from ${object} where id = '${id}'`))[0];

test('a project is confirmed while its amounts and the hours of its jobs are entered: each of them is kept, as one that was entered', async () => {
  for (let round = 0; round < 8; round++) {
    const values = { name: `Confirmed ${round}`, psa_customer: customer, kind: 'delivery', billing_type: 'time_and_materials', planned_revenue: 100 };
    const { id } = await manager.user.create('psa_project', values);
    const job = await addJob(app, manager, id, 'Planned', { rate_card: card, budget_hours: 10 });
    const empty = await addJob(app, manager, id, 'Planned later', { rate_card: card });
    const answers = await Promise.all([
      patch(manager, 'psa_project_job', job, { budget_hours: 20 }),
      patch(manager, 'psa_project_job', empty, { budget_hours: 30 }),
      patch(lead, 'psa_project', id, { planned_revenue: 200 }),
      patch(manager, 'psa_project', id, { status: 'active' }),
      patch(lead, 'psa_project', id, { billing_cap: 50 }),
      manager.user.call('POST', '/data/psa_project_job', { psa_project: id, rate_card: card, name: 'Added', budget_hours: 40 }),
    ]);
    expect(refusals(answers)).toEqual([]);
    const jobs = Object.fromEntries((await app.database.query<Row>(`select name, budget_hours, original_budget_hours as kept from psa_project_job where psa_project = '${id}'`))
      .map((one) => [one.name, [Number(one.budget_hours), one.kept === null ? null : Number(one.kept)]]));
    expect(jobs, `round ${round}`).toMatchObject({ 'Planned later': [30, 30], Added: [40, 40] });
    expect(jobs.Planned[0]).toBe(20);
    expect([10, 20]).toContain(jobs.Planned[1]);
    const project = await rowOf('psa_project', id);
    expect([100, 200]).toContain(Number(project.original_contract_value));
    expect([project.planned_revenue, project.billing_cap, project.original_billing_cap].map(Number)).toEqual([200, 50, 50]);
  }
});

test('people book and change hours while the job and the project become billable and not: in the end every hour says what both say', async () => {
  const project = await staffedProject(app, manager, team, 'Back and forth');
  for (let round = 0; round < 6; round++) {
    const weeks = mondays(`2026-${['01-05', '01-26', '02-16', '03-09', '03-30', '04-20'][round]}`, 3);
    const first: string[] = [];
    for (const person of team) first.push((({ data }) => (data.record ?? data).id)(expectOk(await book(person, project.id, weeks[0]), 'book')));
    const last = { billing_type: ['non_billable', 'time_and_materials'][round % 2], is_billable: round % 3 !== 0 };
    const answers = await Promise.all([
      ...team.flatMap((person, at) => [
        ...weeks.slice(1).map((day) => book(person, project.id, day)), // each starts a week
        patch(person, 'psa_time_entry', first[at], { not_billable: at % 2 === 0 }),
      ]),
      patch(lead, 'psa_project', project.id, { billing_type: last.billing_type }),
      patch(manager, 'psa_project_job', project.job, { is_billable: last.is_billable }),
    ]);
    expect(refusals(answers), `round ${round}`).toEqual([]);
    const wrong = await app.database.query(`
      select e.id, e.entry_date, e.is_billable, e.not_billable from psa_time_entry e
      where e.psa_project = '${project.id}' and e.is_billable is distinct from (${last.billing_type !== 'non_billable' && last.is_billable} and not coalesce(e.not_billable, false))`);
    expect(wrong, `round ${round}: ${JSON.stringify(last)}`).toEqual([]);
  }
  const totals = await app.database.query(`
    select t.id from psa_timesheet t where t.psa_project = '${project.id}'
      and coalesce(t.total_bill_amount, 0) <> (select coalesce(sum(bill_amount), 0) from psa_time_entry where psa_timesheet = t.id and is_billable)`);
  expect(totals).toEqual([]);
});

test('a project is handed over and billed otherwise in one save while its people book and are staffed anew: nobody is turned away', async () => {
  for (let round = 0; round < 4; round++) {
    const project = await staffedProject(app, manager, team, `Handed over ${round}`);
    const rows = await app.database.query<Row>(`select id, person from psa_project_member where psa_project = '${project.id}' and person <> '${manager.id}'`);
    const bookings = team.flatMap((person) => mondays(`2026-0${5 + round}-04`, 3).map((day) => book(person, project.id, day)));
    await new Promise((done) => setTimeout(done, 20 * round)); // the bookings are under way
    const answers = await Promise.all([
      ...bookings,
      patch(lead, 'psa_project', project.id, { project_manager: next.id, billing_type: 'non_billable' }),
      ...rows.map(({ id }) => patch(lead, 'psa_project_member', id, { allocation_percent: 50 })),
    ]);
    expect(refusals(answers), `round ${round}`).toEqual([]);
    expect(await app.database.query(`select id from psa_time_entry where psa_project = '${project.id}' and is_billable`)).toEqual([]);
  }
});

test('a job is deleted while somebody is put on it: they are on a job that is there, or on none', async () => {
  const { id } = await staffedProject(app, manager, [], 'Deleted at once');
  await putOnJob(app, manager, id, team[0], await addJob(app, manager, id, 'So that they are known', { rate_card: card }));
  for (let round = 0; round < 4; round++) {
    // Many pairs: with one alone the two seldom meet.
    const jobs: string[] = [];
    for (let at = 0; at < 10; at++) jobs.push(await addJob(app, manager, id, `Short ${round} ${at}`, { rate_card: card }));
    const pairs = await Promise.all(jobs.map((job) => Promise.all([
      manager.user.call('POST', '/data/psa_project_member', { psa_project: id, person: team[0].id, responsibility: 'consultant', psa_project_job: job }),
      new Promise((done) => setTimeout(done, 15 * round)).then(() => manager.user.call('DELETE', `/data/psa_project_job/${job}`)),
    ])));
    for (const answers of pairs) {
      expect(answers.filter((answer) => answer.ok), refusals(answers).join()).toHaveLength(1);
      expect(answers.filter((answer) => answer.status >= 500)).toEqual([]);
    }
  }
  expect(await app.database.query(`select id from psa_project_member m where psa_project_job is not null and not exists (select 1 from psa_project_job j where j.id = m.psa_project_job)`)).toEqual([]);
  expect(await app.database.query(`select id from psa_project_job j where not exists (select 1 from psa_job_cost c where c.psa_project_job = j.id)`)).toEqual([]);
});

test('two jobs of the same name are added at once: there is one', async () => {
  const { id } = await staffedProject(app, manager, [], 'Same name');
  const answers = await Promise.all(Array.from({ length: 8 }, () => manager.user.call('POST', '/data/psa_project_job', { psa_project: id, rate_card: card, name: 'Twice' })));
  expect(answers.map((answer) => answer.status).sort()).toEqual([201, ...Array(7).fill(409)]);
  expect(await app.database.query(`select count(*)::int as n from psa_project_job where psa_project = '${id}' and name = 'Twice'`)).toEqual([{ n: 1 }]);
});
