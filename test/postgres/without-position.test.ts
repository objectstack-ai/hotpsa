import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type RunningApp, type User } from '../kit/app';
import { inPeople, people, staffedProject, type Person } from '../kit/people';
import { ACCESS, allFields, fieldsFor, POSITIONS, type Position } from './access.table';

/**
 * Without a position no record shows cost, margin or price, and whoever loses a position loses what it opened on the
 * next read. It is tried on the app that runs by itself, and on the app installed into a server as a customer does from the marketplace.
 */
type Row = Record<string, any>;
const NAMES = Object.keys(ACCESS);
/** What somebody decides: hours on a timesheet, and expenses. */
const DECIDED = ['psa_timesheet', 'psa_time_entry', 'psa_expense'];
const closed = (object: string) => allFields(object).filter((field) => !fieldsFor(object, []).includes(field));
/** The fields that hold money. What is known of a person is closed too, and `user` and `active` are words of other answers. */
const MONEY = [...new Set(NAMES.filter((object) => object !== 'psa_person').flatMap(closed))];

describe.each([
  ['on its own', undefined],
  ['installed into a server', 'test/postgres/host.config.ts'],
])('the app %s', (_, into) => {
  let app: RunningApp;
  /** One of each position who has booked and submitted a week, and whoever managed their project. All have lost their position. */
  const left = {} as Record<Position | 'approver', Person>;
  /** Somebody who never had a position, and was handed a request. */
  let handed: Person;
  /** What each of them read before. */
  const before: Record<string, Row[]> = {};

  const isOf = (object: string) => (request: Row) => request.object_name === object;
  const requests = async (user: User) => expectOk(await user.call('GET', '/approvals/requests'), 'requests').data as Row[];
  beforeAll(async () => {
    app = await startApp('objectstack.config.ts', { into });
    for (const position of Object.keys(POSITIONS) as Position[]) [left[position]] = await people(app, 1, POSITIONS[position].position);
    const [approver, other] = await people(app, 2, 'psa_project_manager');
    const [member] = await people(app, 1, 'psa_team_member');
    left.approver = approver;
    const team = Object.keys(POSITIONS).map((position) => left[position as Position]);

    // So that nothing but the position keeps the cost of the project from them later.
    for (const person of [left.manager, left.lead, approver]) await inPeople(app, person, { sees_cost: true });

    const submitted = async (person: Person, project: string) => {
      await person.user.create('psa_time_entry', { psa_project: project, entry_date: '2026-03-04', hours: 8 });
      const [{ id }] = await app.database.query<{ id: string }>(`select id from psa_timesheet where psa_project = '${project}' and owner_id = '${person.id}'`);
      expectOk(await person.user.call('PATCH', `/data/psa_timesheet/${id}`, { status: 'submitted' }), 'submit');
      const [request] = await app.database.query<{ id: string }>(`select id from sys_approval_request where record_id = '${id}'`);
      return request.id;
    };
    const ofLeft = await staffedProject(app, approver, team, 'Jasper');
    for (const person of team) {
      await submitted(person, ofLeft.id);
      await person.user.create('psa_expense', { name: 'Jasper train', psa_project: ofLeft.id, expense_date: '2026-03-04', amount: 84.5, status: 'submitted' });
    }

    const [user] = await app.users(1);
    const [{ id }] = await app.database.query<{ id: string }>(`select id from sys_user where email = '${user.email}'`);
    handed = { user, id };
    const ofLeftCost = `select id from psa_project_cost where psa_project = '${ofLeft.id}'`;
    const [{ id: cost }] = await app.database.query<{ id: string }>(ofLeftCost);
    for (const person of [left.lead, left.finance, approver]) expectOk(await person.user.call('GET', `/data/psa_project_cost/${cost}`), 'read the cost');
    const request = await submitted(member, (await staffedProject(app, other, [member], 'Agate')).id);
    const answer = await other.user.call('POST', `/approvals/requests/${request}/reassign`, { to: id });
    expect(answer.ok, `hand on: ${answer.status} ${answer.message}`).toBe(true);

    for (const [name, person] of Object.entries(left)) {
      before[name] = await requests(person.user);
      for (const row of await app.database.query<{ id: string }>(`select id from sys_user_position where user_id = '${person.id}'`)) {
        expectOk(await app.owner.call('DELETE', `/data/sys_user_position/${row.id}`), 'take the position away');
      }
    }
  });
  afterAll(() => app?.stop());

  const everybody = [...Object.keys(POSITIONS), 'approver', 'handed'] as const;
  const personOf = (name: string) => (name === 'handed' ? handed : left[name as Position]);
  const expectNoMoney = (object: string, row: Row, door: string) =>
    expect(Object.keys(row).filter((field) => closed(object).includes(field)), `${door}: fields of ${object}`).toEqual([]);

  test('the positions had opened prices and cost', () => {
    const shown = (name: string, object = 'psa_timesheet') => MONEY.filter((field) => before[name].filter(isOf(object)).some((request) => field in (request.payload ?? {})));
    for (const name of ['member', 'manager', 'lead', 'finance', 'approver']) expect(shown(name, 'psa_expense'), name).toEqual(['amount']);
    expect(shown('member')).toEqual([]);
    for (const name of ['manager', 'lead', 'approver']) expect(shown(name), name).toEqual(['total_bill_amount']);
    expect(shown('finance').sort()).toEqual(['entries_without_cost', 'known_cost', 'project_cost', 'total_bill_amount', 'total_cost']);
  });

  test.each(everybody)('%s: the requests in the Inbox show no money', async (name) => {
    const rows = await requests(personOf(name).user);
    expect(rows.length, 'requests').toBeGreaterThan(0);
    for (const request of rows) {
      for (const values of [request.payload, request.prior_values, request.opening_reading]) expectNoMoney(request.object_name, values ?? {}, 'a request');
      const { data } = expectOk(await personOf(name).user.call('GET', `/approvals/requests/${request.id}`), 'request');
      for (const field of closed(request.object_name)) expect(JSON.stringify(data), 'one request').not.toContain(`"${field}"`);
    }
  });

  test.each(everybody)('%s: no record shows money, and none is found out by asking', async (name) => {
    const { user } = personOf(name);
    for (const object of NAMES) {
      const list = await user.call('POST', `/data/${object}/query`, {});
      const rows: Row[] = list.ok ? list.data.records : [];
      // Only what waits for somebody's decision reaches them: the timesheet and its hours, and expenses. Nobody was handed an expense.
      if (!['approver', 'handed'].includes(name) || !DECIDED.includes(object) || (name === 'handed' && object === 'psa_expense')) expect(rows, object).toEqual([]);
      else expect(rows.length, object).toBeGreaterThan(0);
      for (const row of rows) {
        expectNoMoney(object, row, 'a list');
        const { data } = expectOk(await user.call('GET', `/data/${object}/${row.id}?expand=${object === 'psa_time_entry' ? 'psa_project,psa_timesheet' : 'psa_project'}`), 'record');
        expectNoMoney(object, data.record ?? data, 'a record');
        for (const field of MONEY) expect(JSON.stringify(data), 'a record with what it refers to').not.toContain(`"${field}"`);
      }
      for (const field of closed(object)) {
        for (const asked of [{ where: { [field]: { $ne: null } } }, { orderBy: [{ field, order: 'asc' }] }, { aggregations: [{ function: 'max', field, alias: 'n' }] }]) {
          const answer = await user.call('POST', `/data/${object}/query`, asked);
          expect([400, 403], `${JSON.stringify(asked)} on ${object}`).toContain(answer.status);
        }
      }
      expect((await user.call('GET', `/data/${object}/export?format=json`)).ok, `export ${object}`).toBe(false);
    }
  });

  test.each(everybody)('%s: neither the history, a search nor a notice tells it', async (name) => {
    const { user } = personOf(name);
    for (const [door, answer] of [
      ['history', await user.call('POST', '/data/sys_activity/query', { limit: 200 })],
      ['search', await user.call('GET', '/search?q=Jasper&limit=100')],
      ['notices', await user.call('GET', '/notifications')],
    ] as const) {
      const told = JSON.stringify(expectOk(answer, door).data);
      for (const field of MONEY) {
        expect(told, `${field} in ${door}`).not.toMatch(new RegExp(`"${field}\\\\?"`));
      }
    }
    for (const measure of ['bill_amount_sum', 'cost_amount_sum']) {
      expect((await user.call('POST', '/analytics/query', { cube: 'psa_time_entry', measures: [measure] })).ok, measure).toBe(false);
    }
  });

  test('with the position back they read what it opens', async () => {
    const { user, id } = left.finance;
    expectOk(await app.owner.call('POST', '/data/sys_user_position', { user_id: id, position: POSITIONS.finance.position }), 'assign');
    const request = (await requests(user)).find(isOf('psa_timesheet'))!;
    expect(request.payload).toMatchObject({ total_cost: 400, total_bill_amount: 800 });
  });
});
