// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp } from '../kit/app';
import { addJob, inPeople, people, putOnJob, staffedProject, type Person } from '../kit/people';

/** A staffing row that an administrator restores from the recycle bin follows the rules of a new one. */
const STAFF = '/data/psa_project_member';
let app: RunningApp;
let lead: Person;
let managers: Person[];
let team: Person[];
let customer: string;
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  [lead] = await people(app, 1, 'psa_delivery_lead');
  managers = await people(app, 3, 'psa_project_manager');
  team = await people(app, 4, 'psa_team_member');
  customer = (await lead.user.create('psa_customer', { name: 'Harbor' })).id;
  for (const person of [...managers, ...team]) await inPeople(app, person);
});
afterAll(() => app?.stop());

const make = async (name: string, more = {}): Promise<string> =>
  (await lead.user.create('psa_project', { name, psa_customer: customer, kind: 'delivery', billing_type: 'fixed_fee', project_manager: managers[0].id, ...more })).id;
const staff = (project: string, who: Person, more = {}) => lead.user.call('POST', STAFF, { psa_project: project, person: who.id, responsibility: 'consultant', ...more });
const handOver = (project: string, to: Person) => lead.user.call('PATCH', `/data/psa_project/${project}`, { project_manager: to.id });
const reads = async (who: Person, project: string) => (await who.user.call('GET', `/data/psa_project/${project}`)).ok;
const said = (answer: Answer) => [answer.status, answer.code, answer.message];

/** The rows of somebody on a project, by id. */
const rowsOf = async (project: string, who: Person) =>
  (await app.database.query<{ id: string }>(`select id from psa_project_member where psa_project = '${project}' and person = '${who.id}' order by id`)).map((row) => row.id);
/** Deletes a row, and returns what restores it. */
const binned = async (path: string) => {
  const { data } = expectOk(await app.owner.call('DELETE', path), 'delete');
  return () => app.owner.call('POST', `${path.slice(0, path.lastIndexOf('/'))}/recycle-bin/${data.recycleBinEntryId}/restore`, {});
};
const offTheProject = async (project: string, who: Person) => binned(`${STAFF}/${(await rowsOf(project, who))[0]}`);
/** The row that the hand-over of a project deleted. */
const handedOverRow = async (project: string) => {
  const [entry] = await app.database.query<{ id: string }>(
    `select b.id from sys_recycle_bin b where b.object_name = 'psa_project_member' and b.snapshot::text like '%${project}%'`,
  );
  return () => app.owner.call('POST', `${STAFF}/recycle-bin/${entry.id}/restore`, {});
};

const kept = async (project: string) => {
  const [row] = await app.database.query<{ project_manager: string | null; team_members: string[] | null }>(`select project_manager, team_members from psa_project where id = '${project}'`);
  return { manager: row.project_manager, team: [...(row.team_members ?? [])].sort() };
};
const ids = (...those: Person[]) => those.map((one) => one.id).sort();
/** The project says what its staffing says: the same people, and a manager who stands there as one. */
const expectInStep = async (project: string, when: string) => {
  const rows = await app.database.query<{ person: string; responsibility: string; job: string | null }>(
    `select person, responsibility, psa_project_job as job from psa_project_member where psa_project = '${project}'`,
  );
  const { manager, team: held } = await kept(project);
  expect(held, when).toEqual([...new Set(rows.map((row) => row.person))].sort());
  const leading = rows.filter((row) => row.responsibility === 'project_manager').map((row) => row.person);
  if (leading.length > 0) expect(leading, when).toContain(manager);
  else expect(manager, when).toBeNull();
  const places = rows.map((row) => `${row.person} ${row.job}`);
  expect(places, when).toHaveLength(new Set(places).size);
};

describe('a restored staffing row', () => {
  test('of a former manager brings them back to the team, and who manages the project now still does', async () => {
    const [former, next] = managers;
    const project = await make('Handed over', { status: 'active' });
    expectOk(await handOver(project, next), 'hand over');
    expect(await reads(former, project)).toBe(false);
    expectOk(await (await handedOverRow(project))(), 'restore');
    expect(await kept(project)).toEqual({ manager: next.id, team: ids(former, next) });
    expect(await reads(former, project)).toBe(true);
  });

  test('of a manager gives a project without one its manager back', async () => {
    const project = await make('Alone');
    const restore = await offTheProject(project, managers[0]);
    expect(await kept(project)).toEqual({ manager: null, team: [] });
    expectOk(await restore(), 'restore');
    expect(await kept(project)).toEqual({ manager: managers[0].id, team: ids(managers[0]) });
    expectOk(await managers[0].user.call('PATCH', `/data/psa_project/${project}`, { description: 'Mine again.' }), 'edit');
  });

  test('lets a team member read the project and book on their job again', async () => {
    const { id: project } = await staffedProject(app, managers[0], [team[0]], 'Back on the team');
    const book = () => team[0].user.call('POST', '/data/psa_time_entry', { psa_project: project, entry_date: '2026-03-02', hours: 1 });
    const restore = await offTheProject(project, team[0]);
    expect([await reads(team[0], project), (await book()).status]).toEqual([false, 403]);
    expectOk(await restore(), 'restore');
    expect(await kept(project)).toEqual({ manager: managers[0].id, team: ids(managers[0], team[0]) });
    expect(await reads(team[0], project)).toBe(true);
    expectOk(await book(), 'book');
  });

  test('is refused when the person is on the same job again, and comes back beside another job', async () => {
    const project = await make('Twice');
    const [one, other] = [await addJob(app, lead, project, 'One'), await addJob(app, lead, project, 'Other')];
    await putOnJob(app, lead, project, team[0], one);
    const restore = await offTheProject(project, team[0]);
    expectOk(await staff(project, team[0], { psa_project_job: one }), 'again');
    const before = await rowsOf(project, team[0]);
    expect(said(await restore())).toEqual([409, 'DUPLICATE_VALUE', 'This person is already on this job. Change their existing staffing row instead of adding another.']);
    expect(await rowsOf(project, team[0])).toEqual(before);
    expectOk(await lead.user.call('PATCH', `${STAFF}/${before[0]}`, { psa_project_job: other }), 'another job');
    expectOk(await restore(), 'restore');
    expect(await rowsOf(project, team[0])).toHaveLength(2);
    await expectInStep(project, 'two jobs');
  });

  test('is refused when the person is on the project again and neither row has a job', async () => {
    const project = await make('Twice without a job');
    expectOk(await staff(project, team[0]), 'staff');
    const restore = await offTheProject(project, team[0]);
    expectOk(await staff(project, team[0]), 'again');
    expect(said(await restore())).toEqual([409, 'DUPLICATE_VALUE',
      'This person is already staffed on this project without a job. Choose a job in their existing staffing row, or in this one.']);
    expect(await rowsOf(project, team[0])).toHaveLength(1);
  });

  test('is refused when its job is no longer active or deleted, or the person is no longer in People', async () => {
    const project = await make('Job gone');
    const job = await addJob(app, lead, project, 'Short');
    await putOnJob(app, lead, project, team[3], job);
    const restore = await offTheProject(project, team[3]);
    const active = (value: boolean) => lead.user.call('PATCH', `/data/psa_project_job/${job}`, { active: value });
    expectOk(await active(false), 'inactive');
    expect(said(await restore())).toEqual([409, 'RECORD_LOCKED',
      'The job of this staffing row is no longer active, so the row cannot be restored. Make the job active again first, or put the person on another job.']);
    expectOk(await active(true), 'active');
    // Nobody is deleted from People through the app.
    await app.database.query(`delete from psa_person where "user" = '${team[3].id}'`);
    expect(said(await restore())).toEqual([409, 'RECORD_LOCKED',
      'This person is no longer in People, so they cannot be put back on a job. Ask a project director or a project accountant to add them there first.']);
    await inPeople(app, team[3]);
    const jobBack = await binned(`/data/psa_project_job/${job}`);
    expect(said(await restore())).toEqual([409, 'RECORD_LOCKED',
      'The job of this staffing row has been deleted, so the row cannot be restored. Put the person on another job of the project.']);
    expect(await kept(project)).toEqual({ manager: managers[0].id, team: ids(managers[0]) });
    expectOk(await jobBack(), 'the job comes back');
    expectOk(await restore(), 'restore');
    await expectInStep(project, 'restored');
  });

  test('comes back with its project as it stood, also on a job that is no longer active', async () => {
    const project = await make('Whole project');
    const job = await addJob(app, lead, project, 'Over');
    await putOnJob(app, lead, project, team[0], job);
    expectOk(await staff(project, managers[1], { responsibility: 'project_manager' }), 'a second manager');
    expectOk(await lead.user.call('PATCH', `/data/psa_project_job/${job}`, { active: false }), 'inactive');
    const before = await kept(project);
    expectOk(await (await binned(`/data/psa_project/${project}`))(), 'restore');
    expect(await kept(project)).toEqual(before);
    await expectInStep(project, 'restored');
    expect(before.team).toEqual(ids(managers[0], managers[1], team[0]));
  });
});

describe('in the same moment', () => {
  test('somebody is put on a project again, and their two old rows are restored: they are on it once', async () => {
    for (let round = 0; round < 8; round++) {
      const project = await make(`Again ${round}`);
      const restores: (() => Promise<Answer>)[] = [];
      for (let old = 0; old < 2; old++) {
        expectOk(await staff(project, team[0]), 'staff');
        restores.push(await offTheProject(project, team[0]));
      }
      const answers = await Promise.all([...restores.map((restore) => restore()), staff(project, team[0])]);
      expect(answers.map((answer) => answer.status).filter((status) => status >= 400), `round ${round}`).toEqual([409, 409]);
      expect(await rowsOf(project, team[0])).toHaveLength(1);
      await expectInStep(project, `round ${round}`);
    }
  });

  test('rows are restored while others join, leave and take the project over: nobody is turned away, and the project follows', async () => {
    const [manager, next] = managers;
    for (let round = 0; round < 8; round++) {
      const project = await make(`Busy ${round}`, { status: 'active' });
      for (const one of team.slice(0, 3)) expectOk(await staff(project, one), 'staff');
      const back = [await offTheProject(project, team[0]), await offTheProject(project, team[1])];
      const [leaving] = await rowsOf(project, team[2]);
      const answers = await Promise.all([
        ...back.map((restore) => restore()),
        staff(project, team[3]),
        lead.user.call('DELETE', `${STAFF}/${leaving}`),
        handOver(project, next),
      ]);
      expect(answers.filter((answer) => !answer.ok).map(said), `round ${round}`).toEqual([]);
      expect(await kept(project)).toEqual({ manager: next.id, team: ids(next, team[0], team[1], team[3]) });
      await expectInStep(project, `round ${round}`);
      expect(await rowsOf(project, manager)).toEqual([]);
    }
  });

  test('a row is restored while its job is deleted: it never stands on a job that is gone', async () => {
    for (let round = 0; round < 8; round++) {
      const project = await make(`Job goes ${round}`);
      const job = await addJob(app, lead, project, 'Goes');
      await putOnJob(app, lead, project, team[0], job);
      const restore = await offTheProject(project, team[0]);
      const answers = await Promise.all([restore(), lead.user.call('DELETE', `/data/psa_project_job/${job}`)]);
      expect(answers.filter((answer) => answer.ok), `round ${round}: ${JSON.stringify(answers.map(said))}`).toHaveLength(1);
      expect(await app.database.query(`
        select m.id from psa_project_member m left join psa_project_job j on j.id = m.psa_project_job
        where m.psa_project = '${project}' and m.psa_project_job is not null and j.id is null`)).toEqual([]);
      await expectInStep(project, `round ${round}`);
    }
  });

  test.each([['without a job', false], ['with a job', true]])('a row %s is restored while its project is deleted: it never stands on a project that is gone', async (name, withJob) => {
    const refusals = new Set<string>();
    for (let round = 0; round < 12; round++) {
      const project = await make(`Project goes ${name} ${round}`);
      if (withJob) await putOnJob(app, lead, project, team[0], await addJob(app, lead, project, 'Goes'));
      else expectOk(await staff(project, team[0]), 'staff');
      const restore = await offTheProject(project, team[0]);
      const deleted = app.owner.call('DELETE', `/data/psa_project/${project}`);
      await new Promise((done) => setTimeout(done, 2 * round)); // the delete is under way
      const answer = await restore();
      await deleted;
      if (!answer.ok) refusals.add(`${answer.status} ${answer.message}`);
      const gone = (await app.database.query(`select id from psa_project where id = '${project}'`)).length === 0;
      if (gone) expect(await rowsOf(project, team[0]), `round ${round}`).toEqual([]);
      else await expectInStep(project, `round ${round}`);
    }
    // Ours when the project went while the restore waited, and the platform's when it was gone before.
    for (const refusal of refusals) expect(refusal).toMatch(/^409 .*(Restore the project first|Restore that record first)/);
  });
});
