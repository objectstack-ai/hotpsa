import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp, type User } from '../kit/app';
import { NightlyFlow } from '../../src/flows/nightly.flow';
import { people, rateCard, staffedProject, type Person } from '../kit/people';

/**
 * Who reads the cost and the margin of a project, and that it follows each change at once: rules 1, 2, 5 and 6 and example 27 of the design
 * (docs/phases/02/design.md).
 */
type Row = Record<string, any>;
const MANAGER = 'psa_project_manager';
const DIRECTOR = 'psa_delivery_lead';

let app: RunningApp;
let finance: Person;
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  [finance] = await people(app, 1, 'psa_finance');
});
afterAll(() => app?.stop());

const one = async <T = Row>(sql: string) => {
  const rows = await app.database.query<T>(sql);
  expect(rows, sql).toHaveLength(1);
  return rows[0];
};
const costOf = async (project: string) => (await one(`select id from psa_project_cost where psa_project = '${project}'`)).id as string;
const personOf = async ({ id }: Person) => (await one(`select id from psa_person where "user" = '${id}'`)).id as string;
/** Puts somebody among the people, marked with *Sees Cost*. */
const marked = async (...those: Person[]) => {
  for (const { id } of those) await finance.user.create('psa_person', { user: id, sees_cost: true });
};
const setPerson = async (person: Person, change: Row) => expectOk(await finance.user.call('PATCH', `/data/psa_person/${await personOf(person)}`, change), 'change the person');
const give = async ({ id }: Person, position: string) => expectOk(await app.owner.call('POST', '/data/sys_user_position', { user_id: id, position }), 'give the position');
const take = async ({ id }: Person, position: string) => {
  const held = await one(`select id from sys_user_position where user_id = '${id}' and position = '${position}'`);
  expectOk(await app.owner.call('DELETE', `/data/sys_user_position/${held.id}`), 'take the position away');
};
const handOver = (by: Person, project: string, to: Person | null) => by.user.call('PATCH', `/data/psa_project/${project}`, { project_manager: to?.id ?? null });

const DOORS = ['record', 'list', 'export', 'search', 'sum', 'activity'];
/** The doors through which somebody finds the cost of a project. `name` is its name, and nothing else is called so. */
const doors = async ({ user }: Person, name: string) => {
  const { id } = await one(`select c.id from psa_project_cost c join psa_project p on p.id = c.psa_project where p.name = '${name}'`);
  const query = (object: string, body: Row) => user.call('POST', `/data/${object}/query`, body);
  const rowsOf = (answer: Answer): Row[] => (answer.ok ? (answer.data.records ?? answer.data) : []);
  const [record, list, exported, search, sum, activity] = await Promise.all([
    user.call('GET', `/data/psa_project_cost/${id}`),
    query('psa_project_cost', {}),
    user.call('GET', '/data/psa_project_cost/export?format=json'),
    user.call('GET', `/search?q=${encodeURIComponent(name)}&limit=100`),
    query('psa_project_cost', { where: { id }, aggregations: [{ function: 'count', alias: 'n' }, { function: 'sum', field: 'actual_labor_cost', alias: 'cost' }] }),
    query('sys_activity', { where: { record_id: id } }),
  ]);
  if (!record.ok) expect([403, 404], 'a record that is not theirs').toContain(record.status);
  const found = {
    record: record.ok,
    list: rowsOf(list).some((row) => row.id === id),
    export: rowsOf(exported).some((row) => row.id === id),
    search: ((expectOk(search, 'search').data.hits ?? []) as Row[]).some((hit) => hit.id === id),
    sum: rowsOf(sum).some((row) => Number(row.n) > 0 || row.cost != null && Number(row.cost) !== 0),
    activity: rowsOf(activity).length > 0,
  };
  return DOORS.filter((door) => found[door as keyof typeof found]);
};
const expectSees = async (person: Person, name: string) => expect(await doors(person, name), `the cost of ${name}`).toEqual(DOORS);
const expectNothing = async (person: Person, name: string) => expect(await doors(person, name), `the cost of ${name}`).toEqual([]);
/** What the project itself shows. */
const project = async ({ user }: Person, id: string) => {
  const answer = await user.call('GET', `/data/psa_project/${id}`);
  return answer.ok ? ((answer.data.record ?? answer.data) as Row) : answer.status;
};
/** Books a day for each of them, submits the weeks, and answers the requests that wait for a decision. */
const submitted = async (id: string, team: Person[], day = '2026-03-04') => {
  await Promise.all(team.map(async ({ user }) => {
    const { data } = expectOk(await user.call('POST', '/data/psa_time_entry', { psa_project: id, entry_date: day, hours: 8 }), 'book');
    const { psa_timesheet } = await one(`select psa_timesheet from psa_time_entry where id = '${(data.record ?? data).id}'`);
    expectOk(await user.call('PATCH', `/data/psa_timesheet/${psa_timesheet}`, { status: 'submitted' }), 'submit');
  }));
  const requests = await app.database.query<{ id: string }>(
    `select r.id from sys_approval_request r join psa_timesheet t on t.id = r.record_id where r.status = 'pending' and t.psa_project = '${id}'`,
  );
  return requests.map((request) => request.id);
};
const approve = ({ user }: Person, request: string) => user.call('POST', `/approvals/requests/${request}/approve`, { comment: 'ok' });
const ok = (answers: Answer[]) => expect(answers.filter((answer) => !answer.ok).map(({ status, code, message }) => `${status} ${code} ${message}`)).toEqual([]);

describe('example 27', () => {
  let pat: Person, ben: Person, lea: Person, other: Person, worker: Person;
  let a: string, b: string;
  beforeAll(async () => {
    [pat, ben, other] = await people(app, 3, MANAGER);
    [lea] = await people(app, 1, DIRECTOR);
    [worker] = await people(app, 1, 'psa_team_member');
    await marked(pat);
    a = (await staffedProject(app, pat, [worker], 'Project A')).id;
    b = (await staffedProject(app, other, [pat, worker], 'Project B')).id;
    for (const [id, manager] of [[a, pat], [b, other]] as const) ok(await Promise.all((await submitted(id, [worker])).map((request) => approve(manager, request))));
  });

  test('Pat sees the contract and the cost of the project they manage, and the contract alone where they are a consultant', async () => {
    expect(await project(pat, a)).toMatchObject({ planned_revenue: 10000 });
    await expectSees(pat, 'Project A');
    // One day of 8 hours at 50, of a contract of 10,000.
    const { data } = expectOk(await pat.user.call('GET', `/data/psa_project_cost/${await costOf(a)}`), 'the cost');
    expect(data.record ?? data).toMatchObject({ name: 'Project A', psa_project: a, project_manager: pat.id, actual_labor_cost: 400, gross_margin: 9600, gross_margin_percent: 96 });
    expect(await project(pat, b)).toMatchObject({ planned_revenue: 10000 });
    await expectNothing(pat, 'Project B');
  });

  test('Lea, a project director without the mark, sees the contract of both and the cost of neither', async () => {
    for (const [id, name] of [[a, 'Project A'], [b, 'Project B']]) {
      expect(await project(lea, id)).toMatchObject({ planned_revenue: 10000 });
      await expectNothing(lea, name);
    }
  });

  test('once Pat hands it to Ben, Pat sees nothing of it, and Ben the contract and not the cost', async () => {
    expectOk(await handOver(pat, a, ben), 'hand over');
    expect(await project(pat, a)).toBe(404);
    await expectNothing(pat, 'Project A');
    expect(await project(ben, a)).toMatchObject({ planned_revenue: 10000, project_manager: ben.id });
    await expectNothing(ben, 'Project A');
    for (const name of ['Project A', 'Project B']) await expectSees(finance, name);
  });
});

describe('each change opens or closes the cost on the next read', () => {
  test('the mark, and being active', async () => {
    const [manager] = await people(app, 1, MANAGER);
    const [director] = await people(app, 1, DIRECTOR);
    await staffedProject(app, manager, [], 'Amber');
    for (const person of [manager, director]) {
      await expectNothing(person, 'Amber'); // not among the people at all
      await marked(person);
      await expectSees(person, 'Amber');
      for (const change of [{ sees_cost: false }, { active: false }]) {
        await setPerson(person, change);
        await expectNothing(person, 'Amber');
        await setPerson(person, { sees_cost: true, active: true });
        await expectSees(person, 'Amber');
      }
    }
  });

  test('the positions, given and taken', async () => {
    const [manager] = await people(app, 1, MANAGER);
    const [other] = await people(app, 1, MANAGER);
    await marked(manager, other);
    const { id } = await staffedProject(app, manager, [], 'Birch');
    await expectNothing(other, 'Birch');
    await give(other, DIRECTOR);
    await expectSees(other, 'Birch');
    // They stay a project manager, of other projects.
    await take(other, DIRECTOR);
    await expectNothing(other, 'Birch');
    expect(await project(other, id)).toBe(404);
    await take(manager, MANAGER);
    await expectNothing(manager, 'Birch');
    await give(manager, MANAGER);
    await expectSees(manager, 'Birch');
  });

  test('a new project manager, chosen on the project or through the staffing', async () => {
    const [first, second] = await people(app, 2, MANAGER);
    const [lead] = await people(app, 1, DIRECTOR);
    await marked(first, second);
    const { id } = await staffedProject(app, first, [], 'Cedar');
    expectOk(await handOver(first, id, second), 'hand over');
    await expectNothing(first, 'Cedar');
    await expectSees(second, 'Cedar');

    expectOk(await lead.user.call('POST', '/data/psa_project_member', { psa_project: id, person: first.id, responsibility: 'project_manager' }), 'staff');
    const held = await one(`select id from psa_project_member where psa_project = '${id}' and person = '${second.id}'`);
    expectOk(await lead.user.call('DELETE', `/data/psa_project_member/${held.id}`), 'take off the staffing');
    await expectNothing(second, 'Cedar');
    await expectSees(first, 'Cedar');

    // Nobody manages it any more.
    expectOk(await lead.user.call('PATCH', `/data/psa_project/${id}`, { status: 'on_hold' }), 'on hold');
    expectOk(await handOver(lead, id, null), 'nobody');
    for (const person of [first, second]) await expectNothing(person, 'Cedar');
    expect(await project(first, id)).toBe(404);
  });
});

test('a share that is left over, or that somebody makes by hand, opens the cost to nobody', async () => {
  const [manager, other, unmarked] = await people(app, 3, MANAGER);
  await marked(manager, other);
  const cost = await costOf((await staffedProject(app, manager, [], 'Juniper')).id);
  for (const person of [other, unmarked]) {
    const shared = await app.database.query(`
      insert into sys_record_share (id, object_name, record_id, recipient_type, recipient_id, access_level, source, organization_id)
      select 'left_over_' || '${person.id}', object_name, record_id, recipient_type, '${person.id}', access_level, 'manual', organization_id
      from sys_record_share where record_id = '${cost}' and recipient_id = '${manager.id}' returning id`);
    expect(shared).toHaveLength(1);
    await expectNothing(person, 'Juniper');
  }
  await expectSees(manager, 'Juniper');
});

test('whoever made the project, or its first booking, reads its cost no more than others do', async () => {
  const [maker, manager] = await people(app, 2, MANAGER);
  const [lead] = await people(app, 1, DIRECTOR);
  const [worker] = await people(app, 1, 'psa_team_member');
  await marked(maker, worker);
  const card = await rateCard(app, 'Dune card');
  const customer = await maker.user.create('psa_customer', { name: 'Dune customer' });
  const values = { psa_customer: customer.id, kind: 'delivery', billing_type: 'fixed_fee', project_manager: manager.id, planned_revenue: 500 };
  const { id } = await maker.user.create('psa_project', { name: 'Dune', ...values });
  await lead.user.create('psa_project', { name: 'Dune two', ...values });
  await manager.user.create('psa_project_member', { psa_project: id, person: worker.id, responsibility: 'consultant', rate_card: card.id });
  await worker.user.create('psa_time_entry', { psa_project: id, entry_date: '2026-03-04', hours: 8 });
  // The team member has the mark, and holds no position that opens cost.
  for (const person of [maker, worker, lead, manager]) for (const name of ['Dune', 'Dune two']) await expectNothing(person, name);
  expect(await project(maker, id)).toBe(404);
  // No list, filter or reference of the project or its hours tells it either.
  for (const person of [maker, worker, lead, manager]) {
    for (const [object, field] of [['psa_project', 'gross_margin'], ['psa_project', 'actual_labor_cost'], ['psa_timesheet', 'project_cost'], ['psa_timesheet', 'project_cost.actual_labor_cost']]) {
      expect((await person.user.call('POST', `/data/${object}/query`, { where: { [field]: { $ne: null } } })).ok, `${object}.${field}`).toBe(false);
    }
  }
});

test('a sample project, which an administrator owns at first, belongs to nobody once it is handed to a project manager', async () => {
  const [manager] = await people(app, 1, MANAGER);
  const [lead] = await people(app, 1, DIRECTOR);
  const { id } = await one(`select id from psa_project where name = 'Clinic Operations Pilot'`);
  expectOk(await handOver(lead, id, manager), 'hand over');
  expect(await one(`select owner_id, project_manager from psa_project where id = '${id}'`)).toEqual({ owner_id: null, project_manager: manager.id });
});

test('a week that is moved counts on the project where it ends up, and the cost follows the name of its project', async () => {
  const [manager] = await people(app, 1, MANAGER);
  const [worker] = await people(app, 1, 'psa_team_member');
  await marked(manager);
  const [from, to] = [await staffedProject(app, manager, [worker], 'Kelp'), await staffedProject(app, manager, [worker], 'Larch')];
  await worker.user.create('psa_time_entry', { psa_project: from.id, entry_date: '2026-03-04', hours: 8 });
  const { id } = await one(`select id from psa_timesheet where psa_project = '${from.id}'`);
  expectOk(await worker.user.call('PATCH', `/data/psa_timesheet/${id}`, { psa_project: to.id }), 'move');
  expectOk(await worker.user.call('PATCH', `/data/psa_timesheet/${id}`, { status: 'submitted' }), 'submit');
  expectOk(await approve(manager, (await one(`select id from sys_approval_request where record_id = '${id}'`)).id), 'approve');
  const cost = async (project: string) => Number((await one(`select actual_labor_cost from psa_project_cost where psa_project = '${project}'`)).actual_labor_cost ?? 0);
  expect([await cost(from.id), await cost(to.id)]).toEqual([0, 400]);

  expectOk(await manager.user.call('PATCH', `/data/psa_project/${to.id}`, { name: 'Larch renamed' }), 'rename');
  expect((await one(`select name from psa_project_cost where psa_project = '${to.id}'`)).name).toBe('Larch renamed');
});

test('nobody makes themselves the manager of a project that they do not manage, nor writes its cost', async () => {
  const [manager, former, guest, stranger] = await people(app, 4, MANAGER);
  const [worker] = await people(app, 1, 'psa_team_member');
  await marked(former, guest, stranger, worker);
  const { id } = await staffedProject(app, former, [guest, worker], 'Elm');
  // Nor does a manager keep a way back, or give one to somebody else.
  for (const who of [former, stranger]) {
    for (const access_level of ['read', 'edit']) {
      expect((await former.user.call('POST', `/data/psa_project/${id}/shares`, { recipient_type: 'user', recipient_id: who.id, access_level })).status).toBe(403);
    }
  }
  expectOk(await handOver(former, id, manager), 'hand over');
  const cost = await costOf(id);
  const row = async (who: Person) => (await app.database.query<Row>(`select id from psa_project_member where psa_project = '${id}' and person = '${who.id}'`))[0]?.id;
  const state = () => one(`
    select p.project_manager, p.owner_id, c.project_manager as on_cost, c.owner_id as cost_owner, c.name, c.actual_labor_cost,
      (select count(*)::int from psa_project_member m where m.psa_project = p.id) as staffing, (select count(*)::int from psa_project_cost) as costs
    from psa_project p join psa_project_cost c on c.psa_project = p.id where p.id = '${id}'`);
  const before = await state();
  expect(before).toMatchObject({ project_manager: manager.id, owner_id: null, on_cost: manager.id, cost_owner: null });
  const attempts = async (me: Person): Promise<[string, string, unknown][]> => [
    ['PATCH', `/data/psa_project/${id}`, { project_manager: me.id }],
    ['PATCH', `/data/psa_project/${id}`, { owner_id: me.id }],
    ['PATCH', `/data/psa_project/${id}`, { description: 'Mine' }],
    ['POST', '/data/psa_project', { id, name: 'Elm', kind: 'internal', project_manager: me.id }],
    ['POST', '/data/psa_project/import', { format: 'json', writeMode: 'update', matchFields: ['id'], rows: [{ id, project_manager: me.id }] }],
    ['POST', '/data/psa_project/batch', { operation: 'upsert', records: [{ id, data: { project_manager: me.id } }] }],
    ['POST', '/data/psa_project_member', { psa_project: id, person: me.id, responsibility: 'project_manager' }],
    ['PATCH', `/data/psa_project_member/${(await row(me)) ?? (await row(manager))}`, { person: me.id, responsibility: 'project_manager' }],
    ['PATCH', `/data/psa_project_cost/${cost}`, { project_manager: me.id }],
    ['PATCH', `/data/psa_project_cost/${cost}`, { owner_id: me.id }],
    ['POST', '/data/psa_project_cost', { psa_project: id, owner_id: me.id }],
    ['DELETE', `/data/psa_project_cost/${cost}`, undefined],
  ];
  for (const me of [former, guest, stranger, worker]) {
    for (const [method, path, body] of await attempts(me)) {
      const answer = await me.user.call(method, path, body);
      expect.soft(answer.ok && answer.data?.ok !== 0, `${method} ${path} ${JSON.stringify(body)}: ${answer.status} ${answer.code}`).toBe(false);
    }
    await expectNothing(me, 'Elm');
  }
  expect(await state()).toEqual(before);
  // Nor does the manager, or Finance, write what it cost; and the manager gives no one the project without handing it over.
  for (const me of [manager, finance]) {
    for (const [method, path, body] of (await attempts(me)).slice(-4)) expect.soft((await me.user.call(method, path, body)).ok, `${method} ${path}`).toBe(false);
  }
  await manager.user.call('PATCH', `/data/psa_project/${id}`, { owner_id: former.id });
  expect(await state()).toEqual(before);
  expect(await project(former, id)).toBe(404);
});

describe('in the same moment', () => {
  test('a project is handed to somebody whose mark is cleared', async () => {
    const [first, second] = await people(app, 2, MANAGER);
    await marked(first, second);
    const { id } = await staffedProject(app, first, [], 'Fern');
    for (let round = 0; round < 3; round += 1) {
      ok(await Promise.all([handOver(first, id, second), setPerson(second, { sees_cost: false })]));
      for (const person of [first, second]) await expectNothing(person, 'Fern');
      expectOk(await handOver(second, id, first), 'back');
      await setPerson(second, { sees_cost: true });
      await expectNothing(second, 'Fern');
      await expectSees(first, 'Fern');
    }
  });

  test('a project is handed over while hours are booked, submitted and approved on it, and the nightly run works', async () => {
    const [first, second] = await people(app, 2, MANAGER);
    const team = await people(app, 6, 'psa_team_member');
    await marked(first, second);
    const { id } = await staffedProject(app, first, team, 'Grove');
    let [from, to] = [first, second];
    const days = ['2026-03-04', '2026-03-11', '2026-03-18'];
    for (const [round, day] of days.entries()) {
      const requests = await submitted(id, team, day);
      const night = nightly();
      const [change, ...answers] = await Promise.all([
        handOver(from, id, to),
        ...requests.map((request) => approve(from, request)),
        ...team.map(({ user }) => user.call('POST', '/data/psa_time_entry', { psa_project: id, entry_date: `2026-04-0${round + 1}`, hours: 1 })),
      ]);
      await night;
      // An approval that comes after the hand-over is refused, and given by the next manager.
      const late = requests.filter((_, i) => !answers[i].ok);
      for (const answer of answers.slice(0, requests.length).filter((one) => !one.ok)) expect([403, 404], `${answer.status} ${answer.code} ${answer.message}`).toContain(answer.status);
      ok([change, ...answers.slice(requests.length), ...(await Promise.all(late.map((request) => approve(to, request))))]);
      expect(await one(`
        select c.project_manager, c.actual_labor_cost::float as cost, p.project_manager as manager, p.owner_id as owner
        from psa_project p join psa_project_cost c on c.psa_project = p.id where p.id = '${id}'`),
      ).toEqual({ project_manager: to.id, cost: 6 * 400 * (round + 1), manager: to.id, owner: null });
      await expectNothing(from, 'Grove');
      await expectSees(to, 'Grove');
      [from, to] = [to, from];
    }
  });

  test('approved timesheets are sent back while others are approved, the project is handed over, and the nightly run works', async () => {
    const [first, second] = await people(app, 2, MANAGER);
    const [director] = await people(app, 1, DIRECTOR);
    const team = await people(app, 6, 'psa_team_member');
    const { id } = await staffedProject(app, first, team, 'Hazel');
    const requests = await submitted(id, team, '2026-03-04');
    ok(await Promise.all(requests.slice(0, 3).map((request) => approve(first, request))));
    const back = await app.database.query<Row>(`select id from psa_timesheet where psa_project = '${id}' and status = 'approved'`);
    expect(back).toHaveLength(3);
    const night = nightly();
    const waiting = requests.slice(3);
    const [change, ...answers] = await Promise.all([
      handOver(first, id, second),
      ...back.map((sheet) => director.user.action('psa_timesheet', 'send_back', { reason: 'Wrong day' }, String(sheet.id))),
      ...waiting.map((request) => approve(first, request)),
    ]);
    await night;
    // An approval that comes after the hand-over is refused, and given by the next manager.
    const late = waiting.filter((_, i) => !answers[back.length + i].ok);
    ok([change, ...answers.slice(0, back.length), ...(await Promise.all(late.map((request) => approve(second, request))))]);
    expect(await one(`select project_manager, actual_labor_cost::float as cost from psa_project_cost where psa_project = '${id}'`))
      .toEqual({ project_manager: second.id, cost: 3 * 400 });
  });
});

/** An administrator starts the nightly run, for a day or for today. */
const nightly = async (day?: string, user: User = app.owner) => {
  const started = expectOk(await user.call('POST', '/automation/nightly_by_hand/trigger', {}), 'start the nightly run').data;
  return expectOk(await user.call('POST', `/automation/nightly_by_hand/runs/${started.runId}/resume`, { inputs: day ? { day } : {} }), 'run it').data as Row;
};

describe('the nightly run', () => {
  let manager: Person, wrong: Person, director: Person;
  beforeAll(async () => {
    [manager, wrong] = await people(app, 2, MANAGER);
    [director] = await people(app, 1, DIRECTOR);
    await marked(manager, wrong, director);
    await staffedProject(app, manager, [], 'Heath');
    await staffedProject(app, manager, [], 'Broken Heath');
  });

  /** Somebody writes into the database that another one manages a project, and lets that one read it instead of its manager. */
  const spoil = async (name: string) => {
    const { id } = await one(`select id from psa_project_cost where name = '${name}'`);
    await app.database.query(`update psa_project_cost set project_manager = '${wrong.id}', name = name || ' (spoilt)' where id = '${id}'`);
    expect(await app.database.query(`update sys_record_share set recipient_id = '${wrong.id}' where record_id = '${id}' and recipient_id = '${manager.id}' returning id`)).toHaveLength(1);
    return id as string;
  };
  const kept = (id: string) => one(`select name, project_manager, owner_id from psa_project_cost where id = '${id}'`);

  test('is waiting for the night', () => {
    expect(NightlyFlow.nodes[0].config).toEqual({ schedule: { type: 'cron', expression: '0 1 * * *', timezone: 'UTC' } });
    const log = app.serverLog();
    expect(log).toMatch(/flow\(s\) +\d+ bound to triggers/);
    expect(log).not.toMatch(/'nightly'.*NOT bound/); // what the platform says when the schedule does not run
  });

  test('puts a list right that was changed by hand, for the day that it is given or for today', async () => {
    for (const day of ['2026-05-01', undefined]) {
      const id = await spoil('Heath');
      await expectNothing(manager, 'Heath');
      expect(await doors(wrong, 'Heath')).toContain('record');
      const done = await nightly(day);
      await expectNothing(wrong, 'Heath');
      await expectSees(manager, 'Heath');
      await expectSees(director, 'Heath');
      expect(await kept(id)).toEqual({ name: 'Heath', project_manager: manager.id, owner_id: null });
      const today = (await one(`select (now() at time zone 'utc')::date::text as today`)).today;
      expect(done.successMessage).toBe(`The nightly run is done for ${day ?? today}.`);
    }
  });

  test('does not take back a hand-over that it meets', async () => {
    const [before, after] = await people(app, 2, MANAGER);
    await marked(before, after);
    const { id } = await staffedProject(app, before, [], 'Iris');
    const cost = await costOf(id);
    let change!: Promise<Answer>;
    let night!: Promise<Row>;
    // The cost is held, so that the hand-over has begun and waits when the run comes to the project.
    await app.database.atOnce(async (database) => {
      await database.query(`select id from psa_project_cost where id = '${cost}' for update`);
      change = handOver(before, id, after);
      await new Promise((done) => setTimeout(done, 1_500));
      night = nightly();
      await new Promise((done) => setTimeout(done, 4_000));
    });
    expectOk(await change, 'hand over');
    await night;
    expect(await kept(cost)).toMatchObject({ project_manager: after.id });
  });

  test('is started by an administrator alone', async () => {
    const [worker] = await people(app, 1, 'psa_team_member');
    for (const { user } of [worker, manager, director, finance]) {
      for (const flow of ['nightly', 'nightly_by_hand']) expect((await user.call('POST', `/automation/${flow}/trigger`, {})).status, flow).toBe(403);
    }
  });

  test('is refused a day that is none', async () => {
    const started = expectOk(await app.owner.call('POST', '/automation/nightly_by_hand/trigger', {}), 'start').data;
    expect((await app.owner.call('POST', `/automation/nightly_by_hand/runs/${started.runId}/resume`, { inputs: { day: 'nonsense' } })).ok).toBe(false);
  });

  test('tells no amount in its history, and adds no line to that of the projects', async () => {
    const lines = () => one(`select count(*)::int as lines from sys_activity where object_name = 'psa_project_cost'`);
    const before = await lines();
    await nightly();
    expect(await lines()).toEqual(before);
    for (const flow of ['nightly', 'nightly_by_hand']) {
      const runs = expectOk(await app.owner.call('GET', `/automation/${flow}/runs`), 'its history').data.runs as Row[];
      expect(runs.length).toBeGreaterThan(0);
      const { data } = expectOk(await app.owner.call('GET', `/automation/${flow}/runs/${runs[0].id}`), 'a run');
      for (const field of ['actual_labor_cost', 'gross_margin', 'planned_revenue', 'total_cost']) expect(JSON.stringify([runs, data]), field).not.toContain(field);
    }
  });

  test('tries what failed once more, and fails when it still does', async () => {
    const run = async () => {
      const started = expectOk(await app.owner.call('POST', '/automation/nightly_by_hand/trigger', {}), 'start').data;
      return app.owner.call('POST', `/automation/nightly_by_hand/runs/${started.runId}/resume`, { inputs: {} });
    };
    for (const [name, by] of [['Once A', manager], ['Once B', wrong]] as const) await staffedProject(app, by, [], name);
    // The database refuses a spoilt margin: "Once" the first time, "Broken" always. A sequence counts also what is rolled back.
    const spoil = async (...names: string[]) => {
      await app.database.query(`drop trigger if exists refuses on psa_project_cost`);
      for (const name of names) {
        const other = name === 'Once B' ? manager : wrong;
        await app.database.query(`update psa_project_cost set project_manager = '${other.id}', name = name || ' (spoilt)' where name = '${name}'`);
      }
      await app.database.query(`
        drop sequence if exists once_a, once_b; create sequence once_a; create sequence once_b;
        create or replace function refuses() returns trigger language plpgsql as $$ begin
          if old.name = 'Once A (spoilt)' and nextval('once_a') = 1 or old.name = 'Once B (spoilt)' and nextval('once_b') = 1 or old.name = 'Broken Heath (spoilt)' then
            raise exception 'Refused by the database.';
          end if;
          return new;
        end $$;
        create trigger refuses before update on psa_project_cost for each row execute function refuses()`);
    };
    const state = async () => Object.fromEntries((await app.database.query<Row>(`
      select p.name, c.name as copied, c.project_manager from psa_project_cost c join psa_project p on p.id = c.psa_project
      where p.name in ('Once A', 'Once B', 'Broken Heath', 'Heath')`)).map((row) => [row.name, [row.copied, row.project_manager]]));
    const right = { 'Once A': ['Once A', manager.id], 'Once B': ['Once B', wrong.id], Heath: ['Heath', manager.id], 'Broken Heath': ['Broken Heath', manager.id] };

    await spoil('Once A', 'Once B');
    expectOk(await run(), 'the second try');
    expect(await state()).toEqual(right);

    await spoil('Once A', 'Once B', 'Broken Heath', 'Heath');
    const answer = await run();
    const refused = { status: 'refused', refusalMessage: expect.stringContaining('could not put right the margin of some') };
    expect(answer.data).toMatchObject(refused);
    expect(expectOk(await app.owner.call('GET', '/automation/nightly/runs'), 'its history').data.runs[0]).toMatchObject(refused);
    expect(await state()).toEqual({ ...right, 'Broken Heath': ['Broken Heath (spoilt)', wrong.id] });

    await app.database.query('drop trigger refuses on psa_project_cost');
    expectOk(await run(), 'the next night');
    expect(await state()).toEqual(right);
  });
});
