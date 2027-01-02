import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp } from '../kit/app';
import { addJob, inPeople, people, putOnJob, type Person } from '../kit/people';

let app: RunningApp;
let customer: { id: string };
let lead: Person;
let managers: Person[];
let member: Person;
/** What an installation brings along that was made before a project needed a manager. */
let old: { id: string };
beforeAll(async () => {
  app = await startApp('test/postgres/before-41.config.ts');
  [lead] = await people(app, 1, 'psa_delivery_lead');
  managers = await people(app, 6, 'psa_project_manager');
  [member] = await people(app, 1, 'psa_team_member');
  customer = await lead.user.create('psa_customer', { name: 'Harbor' });
  old = await lead.user.create('psa_project', { name: 'From before', psa_customer: customer.id, kind: 'delivery', status: 'active' });
  for (const person of [...managers, member]) await inPeople(app, person);
  const upgraded = await app.startAnother('objectstack.config.ts');
  await app.kill(app.origin);
  const moved = ({ user, id }: Person): Person => ({ user: user.at(upgraded), id });
  app = { ...app, origin: upgraded, owner: app.owner.at(upgraded) };
  [lead, member] = [moved(lead), moved(member)];
  managers = managers.map(moved);
});
afterAll(() => app?.stop());

const NEEDS_A_MANAGER = /needs a project manager.*Edit the project.*under Project Manager/;
const delivery = (name: string, more = {}) => ({ name, psa_customer: customer.id, kind: 'delivery', billing_type: 'fixed_fee', ...more });
const make = (person: Person, values: object) => person.user.call('POST', '/data/psa_project', values);
const change = (person: Person, project: string, values: object) => person.user.call('PATCH', `/data/psa_project/${project}`, values);
const staff = (person: Person, project: string, who: Person, responsibility: string) =>
  person.user.call('POST', '/data/psa_project_member', { psa_project: project, person: who.id, responsibility });
/** Puts people on a job of a project, so that they can book there. */
const onAJob = async (project: string, ...those: Person[]) => {
  const job = await addJob(app, lead, project, `Job ${project}`);
  for (const person of those) await putOnJob(app, lead, project, person, job);
  return job;
};
const kept = async (id: string) =>
  (await app.database.query<{ status: string; project_manager: string | null; team_members: string[] | null }>(
    `select status, project_manager, team_members from psa_project where id = '${id}'`,
  ))[0];
/** Who is on the staffing, and as what. */
const staffing = async (id: string) => {
  const rows = await app.database.query<{ id: string; person: string; responsibility: string; psa_project_job: string | null }>(
    `select id, person, responsibility, psa_project_job from psa_project_member where psa_project = '${id}'`,
  );
  return Object.fromEntries(rows.map((row) => [row.person, row]));
};
const roles = async (id: string) => Object.fromEntries(Object.entries(await staffing(id)).map(([person, row]) => [person, row.responsibility]));
const named = (name: string) => app.database.query(`select id from psa_project where name = '${name}'`);
const said = (answer: Answer) => `${answer.status} ${answer.code} ${answer.message}`;
const refused = (answer: Answer, message: RegExp) => {
  expect(answer).toMatchObject({ ok: false, status: 400, code: 'VALIDATION_FAILED' });
  expect(answer.message).toMatch(message);
};

describe('a new project', () => {
  test('is managed by the project manager who makes it, and is among their projects', async () => {
    const [manager] = managers;
    const project = await manager.user.create('psa_project', delivery('Mine'));
    expect(await kept(project.id)).toEqual({ status: 'draft', project_manager: manager.id, team_members: [manager.id] });
    expect(await roles(project.id)).toEqual({ [manager.id]: 'project_manager' });
  });

  test('is managed by nobody yet when a delivery lead makes it, who does not hold the position', async () => {
    const project = await lead.user.create('psa_project', delivery('Nobody yet'));
    expect(await kept(project.id)).toMatchObject({ status: 'draft', project_manager: null });
    expect(await roles(project.id)).toEqual({});
  });

  test('can have somebody else as its manager, who is then the only one on the staffing', async () => {
    const [maker, other] = managers;
    const project = await maker.user.create('psa_project', delivery('For somebody else', { project_manager: other.id }));
    expect(await kept(project.id)).toMatchObject({ project_manager: other.id, team_members: [other.id] });
    expect(await roles(project.id)).toEqual({ [other.id]: 'project_manager' });
  });

  test('needs a billing type when it is a delivery project, and only then', async () => {
    const { billing_type: _, ...without } = delivery('Unbilled');
    refused(await make(lead, without), /Billing Type is required/);
    for (const kind of ['presales', 'internal']) expectOk(await make(lead, { ...without, name: `Unbilled ${kind}`, kind }), kind);
  });
});

describe('a project without a manager', () => {
  test('is refused when it is created as Active, and nothing of it stays', async () => {
    refused(await make(lead, delivery('Born active', { status: 'active' })), NEEDS_A_MANAGER);
    expect(await named('Born active')).toEqual([]);
    const { data } = expectOk(await make(lead, delivery('Born active', { status: 'active', project_manager: managers[0].id })), 'with a manager');
    expect(await roles((data.record ?? data).id)).toEqual({ [managers[0].id]: 'project_manager' });
  });

  test('is refused when it is set to Active, by everybody, and starts once it has one', async () => {
    const project = await lead.user.create('psa_project', delivery('Later active'));
    refused(await change(lead, project.id, { status: 'active' }), NEEDS_A_MANAGER);
    refused(await app.owner.call('PATCH', `/data/psa_project/${project.id}`, { status: 'active' }), NEEDS_A_MANAGER);
    expect((await kept(project.id)).status).toBe('draft');
    expectOk(await change(lead, project.id, { status: 'active', project_manager: managers[0].id }), 'both at once');
    expect(await kept(project.id)).toMatchObject({ status: 'active', project_manager: managers[0].id });
  });

  test('that was Active before this rule opens, saves everything else, and takes a manager', async () => {
    expect(await kept(old.id)).toMatchObject({ status: 'active', project_manager: null });
    expectOk(await lead.user.call('GET', `/data/psa_project/${old.id}`), 'open');
    expectOk(await change(lead, old.id, { name: 'From before, renamed' }), 'rename');
    // As a form that sends every field does.
    expectOk(await change(lead, old.id, { planned_revenue: 5000, status: 'active', project_manager: null, billing_type: null }), 'save the rest');
    expectOk(await change(lead, old.id, { status: 'on_hold' }), 'put on hold');
    refused(await change(lead, old.id, { status: 'active' }), NEEDS_A_MANAGER);
    expectOk(await change(lead, old.id, { status: 'active', project_manager: managers[0].id }), 'choose a manager');
    expect(await roles(old.id)).toEqual({ [managers[0].id]: 'project_manager' });
  });
});

describe('another manager', () => {
  test('chosen on the project takes the place on the staffing, and the one before is off the project', async () => {
    const [maker, other] = managers;
    const project = await lead.user.create('psa_project', delivery('Handed over', { status: 'active', project_manager: maker.id }));
    expectOk(await change(maker, project.id, { project_manager: other.id }), 'hand over');
    expect(await kept(project.id)).toEqual({ status: 'active', project_manager: other.id, team_members: [other.id] });
    expect(await roles(project.id)).toEqual({ [other.id]: 'project_manager' });
    expect((await maker.user.call('GET', `/data/psa_project/${project.id}`)).ok).toBe(false);
    expectOk(await change(other, project.id, { description: 'Mine now.' }), 'the new one edits it');
  });

  test('who is on the team already keeps their job', async () => {
    const [maker, other] = managers;
    const project = await maker.user.create('psa_project', delivery('From the team'));
    expectOk(await staff(maker, project.id, other, 'consultant'), 'put on the team');
    const job = await onAJob(project.id, other);
    const before = (await staffing(project.id))[other.id];
    expect(before.psa_project_job).toBe(job);
    expectOk(await change(maker, project.id, { project_manager: other.id }), 'hand over');
    expect(await staffing(project.id)).toEqual({ [other.id]: { ...before, responsibility: 'project_manager' } });
  });

  test('comes from the staffing too: who manages it follows each change there', async () => {
    const [first, second, third] = managers;
    const project = await first.user.create('psa_project', delivery('Through the staffing'));
    expectOk(await staff(first, project.id, second, 'project_manager'), 'a second manager');
    expect((await kept(project.id)).project_manager).toBe(first.id); // who managed it still does
    const rows = await staffing(project.id);
    expectOk(await lead.user.call('PATCH', `/data/psa_project_member/${rows[first.id].id}`, { responsibility: 'consultant' }), 'step down');
    expect((await kept(project.id)).project_manager).toBe(second.id);
    expect(await roles(project.id)).toEqual({ [first.id]: 'consultant', [second.id]: 'project_manager' });
    expectOk(await lead.user.call('PATCH', `/data/psa_project_member/${rows[second.id].id}`, { person: third.id }), 'another person');
    expect(await kept(project.id)).toMatchObject({ project_manager: third.id, team_members: [first.id, third.id].sort() });
    expectOk(await lead.user.call('DELETE', `/data/psa_project_member/${rows[second.id].id}`), 'take them off a draft');
    expect(await kept(project.id)).toMatchObject({ project_manager: null, team_members: [first.id] });
  });

  test('has to be there before the last one leaves an Active project', async () => {
    const [manager, next] = managers;
    const project = await manager.user.create('psa_project', delivery('Never alone', { status: 'active' }));
    const row = `/data/psa_project_member/${(await staffing(project.id))[manager.id].id}`;
    refused(await change(manager, project.id, { project_manager: null }), NEEDS_A_MANAGER);
    refused(await manager.user.call('PATCH', row, { responsibility: 'consultant' }), NEEDS_A_MANAGER);
    refused(await manager.user.call('DELETE', row), NEEDS_A_MANAGER);
    expect(await roles(project.id)).toEqual({ [manager.id]: 'project_manager' });
    expectOk(await staff(manager, project.id, next, 'project_manager'), 'the next one');
    expectOk(await manager.user.call('DELETE', row), 'leave');
    expect(await kept(project.id)).toMatchObject({ project_manager: next.id, team_members: [next.id] });
  });

  test('is not made by somebody who is only on the team', async () => {
    const [manager, colleague] = managers;
    const project = await manager.user.create('psa_project', delivery('Not yours'));
    for (const person of [colleague, member]) {
      expectOk(await staff(manager, project.id, person, 'consultant'), 'put on the team');
      expect((await change(person, project.id, { project_manager: person.id })).ok).toBe(false);
    }
    expect((await kept(project.id)).project_manager).toBe(manager.id);
  });
});

test('an administrator can still delete an Active project, with its staffing', async () => {
  const project = await managers[0].user.create('psa_project', delivery('By mistake', { status: 'active' }));
  expectOk(await app.owner.call('DELETE', `/data/psa_project/${project.id}`), 'delete');
  expect(await named('By mistake')).toEqual([]);
  expect(await roles(project.id)).toEqual({});
});

describe('in the same moment', () => {
  test('several choose a manager: one is, alone on the staffing, and the others are told', async () => {
    for (let round = 0; round < 5; round++) {
      const project = await lead.user.create('psa_project', delivery(`Race ${round}`, { project_manager: managers[0].id }));
      const answers = await Promise.all(managers.slice(1).map((one) => change(lead, project.id, { project_manager: one.id })));
      expect(answers.filter((answer) => !answer.ok).map((answer) => answer.status)).toEqual(answers.filter((answer) => !answer.ok).map(() => 409));
      const { project_manager, team_members } = await kept(project.id);
      expect(answers.some((answer) => answer.ok)).toBe(true);
      expect(await roles(project.id)).toEqual({ [project_manager!]: 'project_manager' });
      expect(team_members).toEqual([project_manager]);
    }
  });

  test('several are put on a project: each of them is on its team', async () => {
    const [manager, ...team] = managers;
    for (let round = 0; round < 5; round++) {
      const project = await manager.user.create('psa_project', delivery(`Team ${round}`));
      const answers = await Promise.all(team.map((one) => staff(manager, project.id, one, 'consultant')));
      for (const answer of answers) expectOk(answer, 'staff');
      expect([...(await kept(project.id)).team_members!].sort()).toEqual(managers.map((one) => one.id).sort());
    }
  });

  test('a project is started and its manager leaves: it is never Active without one', async () => {
    for (let round = 0; round < 10; round++) {
      const project = await managers[0].user.create('psa_project', delivery(`Start ${round}`));
      const row = (await staffing(project.id))[managers[0].id].id;
      await Promise.all([change(lead, project.id, { status: 'active' }), lead.user.call('DELETE', `/data/psa_project_member/${row}`)]);
      const { status, project_manager } = await kept(project.id);
      expect([status, project_manager]).not.toEqual(['active', null]);
    }
  });

  test('people book while they are staffed anew and the project is handed over: nobody is turned away', async () => {
    const [manager, next, ...team] = managers;
    const weeks = Array.from({ length: 8 }, (_, week) => new Date(Date.UTC(2026, 2, 2 + 7 * week)).toISOString().slice(0, 10));
    for (let round = 0; round < 6; round++) {
      const project = await manager.user.create('psa_project', delivery(`Busy ${round}`));
      await onAJob(project.id, ...team);
      const rows = await staffing(project.id);
      const bookings = team.flatMap((one) =>
        weeks.map((day) => one.user.call('POST', '/data/psa_time_entry', { psa_project: project.id, entry_date: day, hours: 1 })),
      );
      await new Promise((done) => setTimeout(done, 30)); // the bookings are under way
      const changes = team.map((one) => lead.user.call('PATCH', `/data/psa_project_member/${rows[one.id].id}`, { responsibility: 'architect' }));
      const handOver = change(manager, project.id, { project_manager: next.id });
      const answers = await Promise.all([...bookings, ...changes, handOver]);
      expect(answers.filter((answer) => !answer.ok).map(said)).toEqual([]);
      expect((await kept(project.id)).team_members).toHaveLength(team.length + 1);
    }
  });

  const weekly = (person: Person, project: string) =>
    Array.from({ length: 8 }, (_, week) => new Date(Date.UTC(2026, 2, 2 + 7 * week)).toISOString().slice(0, 10)).map((day) =>
      person.user.call('POST', '/data/psa_time_entry', { psa_project: project, entry_date: day, hours: 0.25 }), // each round and test adds to the same days
    );
  // Each of these holds the manager's staffing row and then wants the project, while people are put on it.
  test.each<[string, (project: string, row: string) => Promise<Answer>[]]>([
    ['the manager books eight weeks', (project) => weekly(managers[0], project)],
    ["the manager's staffing is changed", (_, row) => [lead.user.call('PATCH', `/data/psa_project_member/${row}`, { responsibility: 'project_manager', allocation_percent: 50 })]],
    ['the project is handed over', (project) => [change(lead, project, { project_manager: managers[5].id })]],
  ])('people are put on a project while %s: nobody is turned away', async (name, meanwhile) => {
    const turnedAway: string[] = [];
    for (let round = 0; round < 10; round++) {
      const project = await managers[0].user.create('psa_project', delivery(`${name} ${round}`, { status: 'active' }));
      await onAJob(project.id, managers[0]);
      const row = (await staffing(project.id))[managers[0].id].id;
      const answers = await Promise.all([...managers.slice(1, 5).map((one) => staff(lead, project.id, one, 'consultant')), ...meanwhile(project.id, row)]);
      turnedAway.push(...answers.filter((answer) => !answer.ok).map(said));
      expect([...(await kept(project.id)).team_members!].sort()).toEqual(Object.keys(await staffing(project.id)).sort());
    }
    expect(turnedAway).toEqual([]);
  });

  test('the manager books while the project is handed over: it waits for the bookings, also when the caller sends the copies along', async () => {
    const [manager, next] = managers;
    for (let round = 0; round < 10; round++) {
      const project = await manager.user.create('psa_project', delivery(`Last hours ${round}`, { status: 'active' }));
      await onAJob(project.id, manager);
      const bookings = weekly(manager, project.id);
      await new Promise((done) => setTimeout(done, 20)); // the bookings are under way
      const handedOver = await change(lead, project.id, { project_manager: next.id, team_members: [next.id] });
      expectOk(handedOver, 'hand over');
      // Who is off the project cannot book on it any more, and that is the only reason to be turned away.
      expect((await Promise.all(bookings)).filter((answer) => !answer.ok && answer.status !== 403).map(said)).toEqual([]);
      expect(await kept(project.id)).toMatchObject({ project_manager: next.id, team_members: [next.id] });
    }
  });

  test('one is taken off a project while another is put on: the team is who is on the staffing', async () => {
    const [manager, leaving, ...joining] = managers;
    for (let round = 0; round < 10; round++) {
      const project = await manager.user.create('psa_project', delivery(`Swap ${round}`));
      expectOk(await staff(manager, project.id, leaving, 'consultant'), 'staff');
      const row = (await staffing(project.id))[leaving.id].id;
      const answers = await Promise.all([
        lead.user.call('DELETE', `/data/psa_project_member/${row}`),
        ...joining.slice(0, 2).map((one) => staff(lead, project.id, one, 'consultant')),
      ]);
      for (const answer of answers) expectOk(answer, 'change the staffing');
      expect([...(await kept(project.id)).team_members!].sort()).toEqual([manager, ...joining.slice(0, 2)].map((one) => one.id).sort());
    }
  });

  test('the manager books while a rule of the customer hands the project over as the system: it waits for the bookings too', async () => {
    const own = await app.startAnother('test/postgres/own-rule.config.ts');
    const at = ({ user, id }: Person): Person => ({ user: user.at(own), id });
    const [manager, next] = managers.map(at);
    for (let round = 0; round < 10; round++) {
      const project = await manager.user.create('psa_project', delivery(`By a rule ${round}`, { status: 'active' }));
      await onAJob(project.id, manager);
      const bookings = weekly(manager, project.id);
      await new Promise((done) => setTimeout(done, 20)); // the bookings are under way
      expectOk(await at(lead).user.call('PATCH', `/data/psa_customer/${customer.id}`, { notes: `${project.id} ${next.id}` }), 'hand over');
      expect((await Promise.all(bookings)).filter((answer) => !answer.ok && answer.status !== 403).map(said)).toEqual([]);
      expect(await kept(project.id)).toMatchObject({ project_manager: next.id, team_members: [next.id] });
    }
    await app.kill(own);
  });
});
