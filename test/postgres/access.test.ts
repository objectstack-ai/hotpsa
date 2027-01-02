import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import * as objects from '../../src/objects/index';
import { expectOk, startApp, type Answer, type RunningApp, type User } from '../kit/app';
import { inPeople, people, staffedProject, type Person } from '../kit/people';
import { ACCESS, allFields, EXPORTERS, fieldsFor, fieldsForAdministrator, HISTORY, PLATFORM_FIELDS, POSITIONS, unknownField, type Place, type Position, type Reach } from './access.table';

/**
 * Who may see and do what, tried over HTTP on the built app as every position, against the table in `access.table.ts`.
 *
 * Two projects: Quartz with its manager, a member and a colleague of theirs, and Basalt of other people. Of every object there is a record of the
 * member, of the colleague and of Basalt.
 */
type Row = Record<string, any>;
type Where = 'member' | 'colleague' | 'basalt';
const NAMES = Object.keys(ACCESS);
const positions = Object.keys(POSITIONS) as Position[];
const OF_OBJECT = Object.fromEntries(Object.values(objects).map((object) => [object.name, object as unknown as { nameField: string; fields: Record<string, Row> }]));

let app: RunningApp;
let who: Record<Position, Person>;
let quartz: Place;
const records: Record<string, Record<Where, string>> = {};

const id = async (sql: string) => {
  const rows = await app.database.query<{ id: string }>(sql);
  expect(rows, sql).toHaveLength(1);
  return rows[0].id;
};
const newcomer = async () => {
  const [user] = await app.users(1);
  return { user, id: await id(`select id from sys_user where email = '${user.email}'`) };
};
/** Finance marks somebody, so that they read the cost of the projects they manage or direct. */
const seesCost = (person: Person) => inPeople(app, person, { sees_cost: true });
/** A project, as the place of each one on its team. */
const at = async (name: string, manager: Person, team: Person[]) => {
  const { id: project } = await staffedProject(app, manager, team, name);
  return team.map((person): Place => ({ project, manager, person, finance: who.finance, id, newcomer }));
};

beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  const [manager, other] = await people(app, 2, 'psa_project_manager');
  const [member, colleague, stranger] = await people(app, 3, 'psa_team_member');
  const [lead] = await people(app, 1, 'psa_delivery_lead');
  const [finance] = await people(app, 1, 'psa_finance');
  who = { member, manager, lead, finance };

  const [ofMember, ofColleague] = await at('Quartz', manager, [member, colleague]);
  const [ofBasalt] = await at('Basalt', other, [stranger]);
  quartz = ofMember;
  for (const person of [manager, lead]) await seesCost(person);
  for (const object of NAMES) {
    const { record } = ACCESS[object];
    records[object] = { member: await record(ofMember), colleague: await record(ofColleague), basalt: await record(ofBasalt) };
  }

  // Money that moves, so that the history has something to tell.
  const [request] = await app.database.query<{ id: string }>(
    `select id from sys_approval_request where status = 'pending' and record_id = '${records.psa_timesheet.member}'`,
  );
  expectOk(await manager.user.call('POST', `/approvals/requests/${request.id}/approve`, { comment: 'ok' }), 'approve');
  expectOk(await manager.user.call('PATCH', `/data/psa_project/${quartz.project}`, { planned_revenue: 12000 }), 'another price');
  expectOk(await finance.user.call('PATCH', `/data/psa_rate_card/${records.psa_rate_card.member}`, { cost_rate: 51, bill_rate: 101 }), 'another rate');
  expectOk(await finance.user.call('PATCH', `/data/psa_person/${records.psa_person.member}`, { sees_cost: false }), 'no longer sees cost');
  // The settings come with the app, which writes no history.
  expectOk(await finance.user.call('PATCH', `/data/psa_settings/${records.psa_settings.member}`, { estimate_old_after: 20 }), 'another setting');
});
afterAll(() => app?.stop());

/** The records made above that a position reaches. */
const reached = (object: string, position: Position, reach: Reach | undefined) => {
  const { member, colleague, basalt } = records[object];
  const inQuartz = position === 'member' || position === 'manager';
  const ids = reach === 'all' ? [member, colleague, basalt] : reach === 'project' && inQuartz ? [member, colleague] : reach === 'own' && position === 'member' ? [member] : [];
  return [...new Set(ids)].sort();
};
const all = (object: string) => [...new Set(Object.values(records[object]))].sort();
const closedTo = (object: string, held: Position[]) => allFields(object).filter((field) => !fieldsFor(object, held).includes(field));

/** Compares the fields of an answer with the table. `complete`: none of those that the position reads is missing. */
const checkFields = (object: string, answer: Row, held: Position[], door: string, complete = true) => {
  const fields = Object.keys(answer).filter((field) => !PLATFORM_FIELDS.includes(field));
  expect(fields.filter((field) => !allFields(object).includes(field)).map((field) => unknownField(object, field)), door).toEqual([]);
  const expected = fieldsFor(object, held).sort();
  expect(complete ? fields.sort() : fields.filter((field) => !expected.includes(field)), `${door}: the fields of ${object}`).toEqual(complete ? expected : []);
};

const record = (answer: Answer): Row => answer.data.record ?? answer.data;
const query = (user: User, object: string, body: Row) => user.call('POST', `/data/${object}/query`, body);
/** A query by a field that is closed to somebody is refused to them. One that nobody can ask, such as a filter by a formula, is refused to all. */
const expectClosed = async (user: User, object: string, asked: Row) => {
  const answer = await query(user, object, asked);
  if (answer.status !== 403) expect([answer.status, (await query(who.finance.user, object, asked)).status], `${JSON.stringify(asked)} on ${object}`).toEqual([400, 400]);
};
/**
 * The history of these records that somebody reads who holds these positions, or none as an administrator. Of some objects that is the approvals of a
 * record alone, and of a record that none was ever asked for, nothing.
 */
const checkHistory = async (user: User, object: string, ids: string[], held: Position[]) => {
  const where = { object_name: object, record_id: { $in: ids } };
  const { data } = expectOk(await query(user, 'sys_activity', { where, limit: 200 }), 'history');
  const rows = data.records as Row[];
  const count = expectOk(await query(user, 'sys_activity', { where, aggregations: [{ function: 'count', alias: 'n' }] }), 'count of the history');
  expect(Number(count.data.records[0]?.n ?? 0), 'how many lines they are told there are').toBe(rows.length);
  const { objects: narrowed, positions: narrow } = HISTORY.approvalsAlone;
  if (!narrowed.includes(object)) return rows;
  if (held.length > 0 && held.every((position) => narrow.includes(position))) {
    const asked = await app.database.query<{ id: string }>(`select distinct record_id as id from sys_approval_request where record_id in (${ids.map((id) => `'${id}'`).join()})`);
    expect(rows.filter((row) => row.source_object !== 'sys_approval_request'), `the history of ${object} beside its approvals`).toEqual([]);
    expect([...new Set(rows.map((row) => row.record_id))].sort(), `whose approvals in the history of ${object}`).toEqual(asked.map(({ id }) => id).sort());
  } else for (const id of ids) expect(rows.filter((row) => row.record_id === id).map((row) => row.type), `the history of ${object}`).toContain('created');
  return rows;
};
/** The platform says that the person may not, or that there is no such record. Any other answer is about what was sent. */
const isRefused = ({ status, code }: Answer) => status === 404 || status === 405 || (status === 403 && code === 'PERMISSION_DENIED');

for (const position of positions) {
  const label = POSITIONS[position].position;
  describe.each(NAMES)(`${label} on %s`, (object) => {
    const user = () => who[position].user;
    const mine = () => reached(object, position, ACCESS[object].rights[position].read);
    /** Every door to an object that is closed answers so. */
    const isClosed = () => ACCESS[object].rights[position].read === 'none';
    const CLOSED = [403, 'PERMISSION_DENIED'];

    test('reads a record, and what it refers to', async () => {
      const lookups = Object.entries(OF_OBJECT[object].fields).filter(([, field]) => field.reference in ACCESS);
      for (const id of all(object)) {
        const answer = await user().call('GET', `/data/${object}/${id}${lookups.length ? `?expand=${lookups.map(([name]) => name).join(',')}` : ''}`);
        if (!mine().includes(id)) {
          expect([answer.status, answer.data], 'a record out of reach').toEqual([isClosed() ? 403 : 404, undefined]);
          continue;
        }
        const read = record(expectOk(answer, `read ${object}`));
        checkFields(object, read, [position], 'a record');
        for (const [name, field] of lookups) {
          if (read[name] && typeof read[name] === 'object') checkFields(field.reference, read[name], [position], `${name} of a record`, false);
        }
      }
    });

    test('reads a list, filtered and sorted', async () => {
      const title = OF_OBJECT[object].nameField;
      const answer = await query(user(), object, { where: { id: { $in: all(object) } }, orderBy: [{ field: title, order: 'asc' }] });
      if (isClosed()) return expect([answer.status, answer.code]).toEqual(CLOSED);
      const { data } = expectOk(answer, 'list');
      expect(data.records.map((row: Row) => row.id).sort(), 'the records in the list').toEqual(mine());
      for (const row of data.records) checkFields(object, row, [position], 'a list');
      // Whoever could filter or sort by a field that is closed to them would find out what it holds.
      for (const field of closedTo(object, [position])) {
        await expectClosed(user(), object, { where: { [field]: { $ne: null } } });
        await expectClosed(user(), object, { orderBy: [{ field, order: 'asc' }] });
        const named = expectOk(await query(user(), object, { fields: ['id', field] }), 'asked by name');
        for (const row of named.data.records) expect(row, `${object}.${field} asked by name`).not.toHaveProperty(field);
      }
    });

    test(EXPORTERS.includes(position) ? 'exports what it reads' : 'exports nothing', async () => {
      const answer = await user().call('GET', `/data/${object}/export?format=json`);
      if (!EXPORTERS.includes(position)) return expect([answer.status, answer.code]).toEqual([403, 'EXPORT_NOT_PERMITTED']);
      if (isClosed()) return expect([answer.status, answer.data]).toEqual([403, undefined]);
      const rows = (expectOk(answer, 'export').data as Row[]).filter((row) => all(object).includes(row.id));
      expect(rows.map((row) => row.id).sort(), 'the records in the export').toEqual(mine());
      for (const row of rows) checkFields(object, row, [position], 'an export');
      for (const field of closedTo(object, [position])) {
        const named = expectOk(await user().call('GET', `/data/${object}/export?format=json&fields=id,${field}`), 'export by name');
        for (const row of named.data as Row[]) expect(row[field] ?? null, `${object}.${field} exported by name`).toBeNull();
      }
    });

    test('counts and adds up what it reads', async () => {
      const answer = await query(user(), object, { where: { id: { $in: all(object) } }, aggregations: [{ function: 'count', alias: 'n' }] });
      if (isClosed()) return expect([answer.status, answer.code]).toEqual(CLOSED);
      const count = expectOk(answer, 'count');
      expect(Number(count.data.records[0]?.n ?? 0)).toBe(mine().length);
      for (const field of closedTo(object, [position])) {
        await expectClosed(user(), object, { aggregations: [{ function: 'max', field, alias: 'n' }] });
        await expectClosed(user(), object, { groupBy: [field], aggregations: [{ function: 'count', alias: 'n' }] });
      }
    });

    test('reads the history', async () => {
      const closed = closedTo(object, [position]);
      const { data } = expectOk(await query(user(), 'sys_activity', { where: { record_id: { $in: all(object) } }, limit: 200 }), 'history');
      const whose = [...new Set(data.records.map((row: Row) => row.record_id))].sort();
      if (HISTORY.approvalsAlone.objects.includes(object)) {
        expect(whose.filter((id) => !mine().includes(id as string)), 'the history of records that they do not read').toEqual([]);
        await checkHistory(user(), object, mine(), [position]);
      }
      // Every record has at least the line that says it was created.
      else expect(whose, 'whose history').toEqual(ACCESS[object].ofOnePerson ? [] : mine());
      for (const row of data.records as Row[]) {
        const { old, new: after, summary_message } = JSON.parse(row.metadata ?? '{}');
        for (const values of [old, after]) if (values) checkFields(object, values, [position], 'the history', false);
        const changed = [...(row.changed_fields ?? []), ...(summary_message?.changes ?? []).map((change: Row) => change.field)];
        expect(changed.filter((field) => closed.includes(field)), 'changes in the history').toEqual([]);
        for (const field of closed) expect(row.summary, `${object}.${field} in the history`).not.toContain(OF_OBJECT[object].fields[field].label);
      }
      expect((await user().call('GET', `/data/sys_audit_log?object_name=${object}`)).status, 'the log of the administrators').toBe(403);
    });

    test('creates, edits and deletes no more than it may', async () => {
      const { rights, values, change } = ACCESS[object];
      const allowed = rights[position];
      const open = Object.entries(await values(quartz)).filter(([field]) => !closedTo(object, [position]).includes(field));
      const created = await user().call('POST', `/data/${object}`, Object.fromEntries(open));
      expect(isRefused(created), `create: ${created.status} ${created.code} ${created.message}`).toBe(!allowed.create);
      for (const id of all(object)) {
        const edited = await user().call('PATCH', `/data/${object}/${id}`, change);
        expect(isRefused(edited), `edit: ${edited.status} ${edited.code} ${edited.message}`).toBe(!reached(object, position, allowed.edit).includes(id));
        // Who may delete is in `security.test.ts`. Here nothing is deleted that the tests still read.
        if (!allowed.delete || !mine().includes(id)) expect(isRefused(await user().call('DELETE', `/data/${object}/${id}`)), 'delete').toBe(true);
      }
    });
  });

  test(`${label} searches`, async () => {
    const found = new Set<string>();
    const [{ name }] = await app.database.query<{ name: string }>(`select name from psa_person where id = '${records.psa_person.member}'`);
    for (const word of ['Quartz', 'Basalt', name]) {
      const { data } = expectOk(await who[position].user.call('GET', `/search?q=${word}&limit=100`), 'search');
      for (const hit of (data.hits as Row[]).filter((hit) => hit.object in ACCESS)) {
        checkFields(hit.object, hit.record, [position], `a search for ${word}`);
        const { read } = ACCESS[hit.object].rights[position];
        if (all(hit.object).includes(hit.id)) expect(reached(hit.object, position, read), `${hit.object} "${hit.title}"`).toContain(hit.id);
        found.add(hit.object);
      }
    }
    expect([...found].sort()).toEqual(expect.arrayContaining(['psa_customer', 'psa_person', 'psa_project', 'psa_project_member', 'psa_rate_card', 'psa_timesheet']));
  });
}

test.each(positions)('the requests in the Inbox of %s show no more of a timesheet than the timesheet does', async (position) => {
  const { data } = expectOk(await who[position].user.call('GET', '/approvals/requests'), 'requests');
  for (const request of data as Row[]) {
    for (const values of [request.payload, request.prior_values, request.opening_reading]) checkFields(request.object_name, values ?? {}, [position], 'a request', false);
  }
  if (position === 'manager') expect(data.map((request: Row) => request.record_id)).toContain(records.psa_timesheet.colleague);
});

test.each(positions)('a chart of %s adds up only what they read', async (position) => {
  for (const field of ['bill_amount', 'cost_amount']) {
    const { status } = await who[position].user.call('POST', '/analytics/query', { cube: 'psa_time_entry', measures: [`${field}_sum`] });
    expect(status, field).toBe(fieldsFor('psa_time_entry', [position]).includes(field) ? 200 : 403);
  }
});

test('no refusal tells a delivery lead what a rate card costs', async () => {
  // It costs 51. A price that is refused below that, and taken above, would say so.
  for (const bill_rate of [200, 51, 50, 1]) {
    const answer = await who.lead.user.call('PATCH', `/data/psa_rate_card/${records.psa_rate_card.member}`, { bill_rate });
    expect([answer.status, answer.message], `a price of ${bill_rate}`).toEqual([200, undefined]);
  }
});

const readsAs = async (user: User, held: Position[], recordOf = (object: string) => records[object].member) => {
  for (const object of NAMES) {
    const answer = await user.call('GET', `/data/${object}/${recordOf(object)}`);
    if (ACCESS[object].ofOnePerson) expect(answer.status, `${object} of somebody else`).toBe(404);
    // An object that is closed to each of the positions is closed to who holds them all.
    else if (held.every((position) => ACCESS[object].rights[position].read === 'none')) expect([answer.status, answer.data], object).toEqual([403, undefined]);
    else {
      checkFields(object, record(expectOk(answer, object)), held, held.join(' and '));
      await checkHistory(user, object, [recordOf(object)], held);
    }
  }
};
const alsoHolds = async (person: Person, position: Position) =>
  expectOk(await app.owner.call('POST', '/data/sys_user_position', { user_id: person.id, position: POSITIONS[position].position }), 'assign');

describe('a project that one runs, and on which another project manager works', () => {
  let place: Place;
  let guest: Person;
  const made: Record<string, string> = {};
  beforeAll(async () => {
    const [both, other] = await people(app, 2, 'psa_project_manager');
    const [colleague] = await people(app, 1, 'psa_team_member');
    await alsoHolds(both, 'member');
    guest = other;
    for (const person of [both, guest]) await seesCost(person);
    [place] = await at('Onyx', both, [colleague, guest]);
    for (const object of NAMES) made[object] = await ACCESS[object].record(place);
  });

  test('member and manager read there what a project manager reads', () => readsAs(place.manager.user, ['member', 'manager'], (object) => made[object]));

  test('the other one reads the project, and changes nothing on it', async () => {
    const { user } = guest;
    const { project } = place;
    for (const object of ['psa_project', 'psa_project_member']) {
      checkFields(object, record(expectOk(await user.call('GET', `/data/${object}/${made[object]}`), object)), ['manager'], 'a project of somebody else');
    }
    for (const [method, path, body] of [
      ['PATCH', `psa_project/${project}`, { description: 'Changed' }],
      ['PATCH', `psa_project/${project}`, { owner_id: guest.id }],
      ['PATCH', `psa_project/${project}`, { project_manager: guest.id }],
      ['POST', 'psa_project_member', { psa_project: project, person: (await newcomer()).id, responsibility: 'consultant' }],
      ['PATCH', `psa_project_member/${made.psa_project_member}`, { allocation_percent: 50 }],
      ['DELETE', `psa_project_member/${made.psa_project_member}`],
      ['GET', `psa_project_cost/${made.psa_project_cost}`],
      ['GET', `psa_timesheet/${made.psa_timesheet}`],
      ['PATCH', `psa_timesheet/${made.psa_timesheet}`, { status: 'approved' }],
      ['GET', `psa_time_entry/${made.psa_time_entry}`],
    ] as [string, string, Row?][]) {
      const answer = await user.call(method, `/data/${path}`, body);
      expect.soft(isRefused(answer), `${method} ${path} ${JSON.stringify(body)}: ${answer.status} ${answer.code} ${answer.message}`).toBe(true);
    }
  });
});

test.each(['member', 'manager', 'lead', 'finance'] as Position[])('who runs the server finds no row of My Week of somebody else with the position %s either', async (position) => {
  const [{ id }] = await app.database.query<{ id: string }>(`select id from sys_user where email = '${app.owner.email}'`);
  const given = expectOk(await app.owner.call('POST', '/data/sys_user_position', { user_id: id, position: POSITIONS[position].position }), 'assign').data;
  try {
    const { status, data } = await query(app.owner, 'psa_week_row', {});
    expect([status, data?.records]).toEqual([200, []]);
    expect((await app.owner.call('GET', `/data/psa_week_row/${records.psa_week_row.member}`)).status).toBe(404);
  } finally {
    expectOk(await app.owner.call('DELETE', `/data/sys_user_position/${(given.record ?? given).id}`), 'take it away');
  }
});

describe('somebody with several rights reads what any of them opens', () => {
  test.each([
    ['member', 'finance'],
    ['manager', 'finance'],
    ['member', 'lead'],
    ['manager', 'lead'],
    ['lead', 'finance'],
  ] as [Position, Position][])('%s and %s', async (first, second) => {
    const [person] = await people(app, 1, POSITIONS[first].position);
    await alsoHolds(person, second);
    await seesCost(person);
    await readsAs(person.user, [first, second]);
  });

  test('an administrator reads everything but prices and cost, and with the position Finance those too', async () => {
    const readsWithoutMoney = async (user: User, held: Position[] = []) => {
      for (const object of NAMES) {
        const answer = await user.call('GET', `/data/${object}/${records[object].member}`);
        if (ACCESS[object].ofOnePerson) {
          // Without a position the whole object is closed to them, and with one they read their own.
          expect(answer.status, `${object} of somebody else`).toBe(held.length === 0 ? 403 : 404);
          const { status, data } = await query(user, object, {});
          expect([status, data?.records], `the list of ${object}`).toEqual(held.length === 0 ? [403, undefined] : [200, []]);
          continue;
        }
        const read = record(expectOk(answer, object));
        expect(Object.keys(read).filter((field) => !PLATFORM_FIELDS.includes(field)).sort(), object).toEqual(fieldsForAdministrator(object, held).sort());
        await checkHistory(user, object, [records[object].member], []);
      }
    };
    await readsWithoutMoney(app.owner);
    const [user] = await app.users(1, 'admin_full_access');
    await readsWithoutMoney(user);
    const [{ id }] = await app.database.query<{ id: string }>(`select id from sys_user where email = '${user.email}'`);
    const setsCost = async () => (await user.call('PATCH', `/data/psa_rate_card/${records.psa_rate_card.member}`, { cost_rate: 51 })).status;
    expect(await setsCost()).toBe(403);
    await alsoHolds({ user, id }, 'member');
    await readsWithoutMoney(user, ['member']);
    expect(await setsCost()).toBe(403);
    await alsoHolds({ user, id }, 'manager');
    for (const object of NAMES) {
      const read = await user.call('GET', `/data/${object}/${records[object].member}`);
      // The position shows them cost and margin, and so of the projects alone that they manage, once they are marked. The cost of a job stands under that.
      if (['psa_project_cost', 'psa_job_cost'].includes(object) || ACCESS[object].ofOnePerson) expect(read.status, object).toBe(404);
      else expectOk(read, `${object} as a manager too`);
    }
    await alsoHolds({ user, id }, 'finance');
    await readsAs(user, ['finance']);
    expect(await setsCost()).toBe(200);
  });
});

describe('people', () => {
  const PEOPLE = '/data/psa_person';
  const MARKED = /permission to edit one or more of the fields/;
  const FIXED = 'The user of a person cannot be changed. Make this person inactive, and add the other user as a person of their own.';
  const kept = async (id: string) =>
    (await app.database.query<Row>(`select "user", sees_cost, weekly_hours::float, active from psa_person where id = '${id}'`))[0];
  const peopleOf = (user: string) => app.database.query<Row>(`select id, sees_cost from psa_person where "user" = '${user}'`);
  const imported = async (user: User, body: Row) => expectOk(await user.call('POST', `${PEOPLE}/import`, { format: 'json', ...body }), 'import').data;

  test('a delivery lead adds somebody and changes their hours', async () => {
    const somebody = await quartz.newcomer();
    const { id, name } = await who.lead.user.create('psa_person', { user: somebody.id });
    expect(name).toBe(somebody.user.email.split('@')[0]);
    expect(await kept(id)).toEqual({ user: somebody.id, sees_cost: false, weekly_hours: 40, active: true });
    expectOk(await who.lead.user.call('PATCH', `${PEOPLE}/${id}`, { weekly_hours: 32, active: false }), 'change');
    expect(await kept(id)).toEqual({ user: somebody.id, sees_cost: false, weekly_hours: 32, active: false });
  });

  test.each(['member', 'manager', 'lead'] as Position[])('%s neither sets nor clears that somebody sees cost', async (position) => {
    const { user } = who[position];
    const somebody = await quartz.newcomer();
    for (const sees_cost of [true, false]) {
      const created = await user.call('POST', PEOPLE, { user: somebody.id, sees_cost });
      expect([created.status, created.code]).toEqual([403, 'PERMISSION_DENIED']);
      // One marked and one not marked, each to be turned.
      const id = sees_cost ? records.psa_person.member : records.psa_person.colleague;
      const before = await kept(id);
      expect(before.sees_cost).toBe(!sees_cost);
      const changed = await user.call('PATCH', `${PEOPLE}/${id}`, { sees_cost });
      expect([changed.status, changed.code]).toEqual([403, 'PERMISSION_DENIED']);
      expect(await kept(id)).toEqual(before);
    }
    expect(await peopleOf(somebody.id)).toEqual([]);
  });

  const OWN = 'Nobody changes Active on their own entry. Ask somebody else who keeps the people, a project director or a project accountant.';
  test.each([
    ['a delivery lead', async () => (await people(app, 1, 'psa_delivery_lead'))[0]],
    ['Finance', async () => (await people(app, 1, 'psa_finance'))[0]],
    ['an administrator', async () => ({ user: app.owner, id: (await app.database.query<Row>(`select id from sys_user where email = '${app.owner.email}'`))[0].id })],
  ] as [string, () => Promise<Person>][])('%s does not change Active on their own entry, and somebody else does', async (_, made) => {
    const me = await made();
    const [{ user: another }] = await people(app, 1, 'psa_delivery_lead');
    const { id } = await another.create('psa_person', { user: me.id });
    for (const active of [false, true]) {
      // Both ways: first they are active and would leave, then somebody else has made them inactive and they would come back.
      const before = await kept(id);
      expect(before.active).toBe(!active);
      for (const value of active ? [true] : [false, null]) {
        const changed = await me.user.call('PATCH', `${PEOPLE}/${id}`, { active: value, weekly_hours: 20 });
        expect([changed.status, changed.code, changed.message]).toEqual([403, 'FORBIDDEN', OWN]);
      }
      for (const body of [
        { rows: [{ id, active }], writeMode: 'update', matchFields: ['id'] },
        { rows: [{ user: me.id, active }], writeMode: 'upsert', matchFields: ['user'] },
      ]) {
        const { ok, results } = await imported(me.user, body);
        expect([ok, results[0].error], JSON.stringify(body)).toEqual([0, expect.stringContaining(OWN)]);
      }
      for (const [path, body] of [
        [`${PEOPLE}/updateMany`, { records: [{ id, data: { active } }] }],
        [`${PEOPLE}/batch`, { operation: 'update', records: [{ id, data: { active } }] }],
        ['/batch', { operations: [{ object: 'psa_person', action: 'update', id, data: { active } }] }],
        [PEOPLE, { user: me.id, active }], // a second entry beside the first
      ] as [string, unknown][]) await me.user.call('POST', path, body);
      await me.user.call('DELETE', `${PEOPLE}/${id}`);
      expect(await peopleOf(me.id)).toHaveLength(1);
      expect(await kept(id)).toEqual(before);
      // The rest of their entry is theirs to change, also in a form that sends Active along as it is.
      expectOk(await me.user.call('PATCH', `${PEOPLE}/${id}`, { active: !active, weekly_hours: active ? 31 : 30 }), 'hours');
      expectOk(await another.call('PATCH', `${PEOPLE}/${id}`, { active }), 'somebody else');
      expect((await kept(id)).active).toBe(active);
    }
  });

  test('a delivery lead does neither by an import', async () => {
    const somebody = await quartz.newcomer();
    const { lead } = who;
    const id = records.psa_person.member;
    const before = await kept(id);
    for (const [body, refusal] of [
      [{ rows: [{ user: somebody.id, sees_cost: true }] }, MARKED],
      [{ rows: [{ user: before.user, sees_cost: true }], writeMode: 'upsert', matchFields: ['user'] }, MARKED],
      [{ rows: [{ id, sees_cost: true }], writeMode: 'update', matchFields: ['id'] }, MARKED],
      [{ rows: [{ id, user: somebody.id }], writeMode: 'update', matchFields: ['id'] }, FIXED],
      [{ rows: [{ id, user: somebody.id }], writeMode: 'upsert', matchFields: ['id'] }, FIXED],
    ] as [Row, string | RegExp][]) {
      const { ok, results } = await imported(lead.user, body);
      expect([ok, results[0].error], JSON.stringify(body)).toEqual([0, expect.stringMatching(refusal)]);
    }
    const job = expectOk(await lead.user.call('POST', `${PEOPLE}/import/jobs`, { format: 'json', rows: [{ user: somebody.id, sees_cost: true }] }), 'job').data.jobId;
    await expect.poll(async () => (await lead.user.call('GET', `/data/import/jobs/${job}`)).data.status, { timeout: 30_000 }).not.toMatch(/pending|running/);
    expect(await kept(id)).toEqual(before);
    expect(await peopleOf(somebody.id)).toEqual([]);
    // What they may do by an import: a person with their name, and without the mark.
    expect((await imported(lead.user, { rows: [{ user: somebody.id }] })).ok).toBe(1);
    const [made] = await app.database.query<Row>(`select name, sees_cost from psa_person where "user" = '${somebody.id}'`);
    expect(made).toEqual({ name: somebody.user.email.split('@')[0], sees_cost: false });
  });

  test('nobody writes several people in one call, and none of the calls that do so gets through', async () => {
    const id = records.psa_person.member;
    const before = await kept(id);
    const somebody = await quartz.newcomer();
    for (const data of [{ sees_cost: true }, { user: somebody.id }]) {
      for (const [path, body] of [
        [`${PEOPLE}/updateMany`, { records: [{ id, data }] }],
        [`${PEOPLE}/batch`, { operation: 'update', records: [{ id, data }] }],
        [`${PEOPLE}/batch`, { operation: 'upsert', records: [{ id, data }] }],
        [`${PEOPLE}/createMany`, [{ user: somebody.id, ...data }]],
        ['/batch', { operations: [{ object: 'psa_person', action: 'update', id, data }] }],
        ['/batch', { operations: [{ object: 'psa_person', action: 'create', data: { user: somebody.id, ...data } }] }],
      ] as [string, unknown][]) {
        expect((await who.lead.user.call('POST', path, body)).ok, `${path} ${JSON.stringify(body)}`).toBe(false);
      }
    }
    expect(await kept(id)).toEqual(before);
    expect(await peopleOf(somebody.id)).toEqual([]);
  });

  test.each([['a delivery lead', () => who.lead.user], ['Finance', () => who.finance.user], ['an administrator', () => app.owner]] as [string, () => User][])(
    '%s cannot give a person to another user',
    async (_, user) => {
      const id = records.psa_person.colleague;
      const before = await kept(id);
      const somebody = await quartz.newcomer();
      const changed = await user().call('PATCH', `${PEOPLE}/${id}`, { user: somebody.id });
      expect([changed.status, changed.code, changed.message]).toEqual([400, 'VALIDATION_FAILED', FIXED]);
      // A call that creates one and names an existing person, and a copy of somebody who sees cost.
      expect((await user().call('POST', PEOPLE, { id, user: somebody.id })).ok).toBe(false);
      expect((await user().call('POST', `${PEOPLE}/${id}/clone`, { user: somebody.id })).ok).toBe(false);
      expect(await kept(id)).toEqual(before);
      expect(await peopleOf(somebody.id)).toEqual([]);
    },
  );

  test('Finance sets and clears the mark, also when it adds or imports somebody', async () => {
    const [one, two] = [await quartz.newcomer(), await quartz.newcomer()];
    const { id } = await who.finance.user.create('psa_person', { user: one.id, sees_cost: true });
    expect((await kept(id)).sees_cost).toBe(true);
    expectOk(await who.finance.user.call('PATCH', `${PEOPLE}/${id}`, { sees_cost: false }), 'clear');
    expect((await kept(id)).sees_cost).toBe(false);
    expect((await imported(who.finance.user, { rows: [{ user: two.id, sees_cost: true }] })).ok).toBe(1);
    expect((await peopleOf(two.id))[0].sees_cost).toBe(true);
  });

  test('after a user is renamed, the person has the new name from the next time it is saved', async () => {
    const somebody = await quartz.newcomer();
    const { id } = await who.lead.user.create('psa_person', { user: somebody.id });
    expectOk(await somebody.user.call('POST', '/auth/update-user', { name: 'Renamed' }), 'rename');
    expectOk(await who.lead.user.call('PATCH', `${PEOPLE}/${id}`, { weekly_hours: 30 }), 'save');
    expect(await app.database.query(`select name from psa_person where id = '${id}'`)).toEqual([{ name: 'Renamed' }]);
  });

  test('one user becomes one person, also when two people add them at the same moment', async () => {
    const somebody = await quartz.newcomer();
    const answers = await Promise.all(
      Array.from({ length: 12 }, (_, n) => (n % 2 ? who.lead : who.finance).user.call('POST', PEOPLE, { user: somebody.id })),
    );
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, ...Array(11).fill(409)]);
    expect(answers.find((answer) => !answer.ok)!.message).toBe('A record with this User already exists');
    expect(await peopleOf(somebody.id)).toHaveLength(1);
  });

  test('the mark stays when a delivery lead changes the hours in the same moment', async () => {
    for (let round = 1; round <= 10; round += 1) {
      const id = records.psa_person.basalt;
      const sees_cost = round % 2 === 0;
      const answers = await Promise.all([
        who.finance.user.call('PATCH', `${PEOPLE}/${id}`, { sees_cost }),
        who.lead.user.call('PATCH', `${PEOPLE}/${id}`, { weekly_hours: 20 + round }),
      ]);
      for (const answer of answers) expectOk(answer, 'change');
      expect(await kept(id)).toMatchObject({ sees_cost, weekly_hours: 20 + round });
    }
  });
});
