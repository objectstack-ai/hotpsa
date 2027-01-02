import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp, type User } from '../kit/app';
import { CloseTimeAction } from '../../src/actions/close_time.action';
import { inPeople, people, staffedProject, type Person } from '../kit/people';

/** Closing time through a day, and sending an approved timesheet back: rules 7 and 9 of docs/phases/02/design.md. */
let app: RunningApp;
let manager: Person;
let next: Person; // manages a project after `manager`
let lead: Person;
let finance: Person;
let team: Person[];
let settings: string;
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  [manager, next] = await people(app, 2, 'psa_project_manager');
  [lead] = await people(app, 1, 'psa_delivery_lead');
  [finance] = await people(app, 1, 'psa_finance');
  team = await people(app, 6, 'psa_team_member');
  const rows = await app.database.query<{ id: string; estimate_old_after: string }>('select id, estimate_old_after from psa_settings');
  expect(rows.map((row) => Number(row.estimate_old_after)), 'one row, with 14 days').toEqual([14]);
  settings = rows[0].id;
});
afterAll(() => app?.stop());

const closedThrough = async () => (await app.database.query<{ day: string | null }>('select closed_through::text as day from psa_settings'))[0].day?.slice(0, 10) ?? null;
const close = (who: User, day: string) => who.action('psa_settings', 'close_time', { day, waiting: 0 }, settings);
const open = (who: User, from: string, through: string) => who.action('psa_settings', 'open_time_again', { from, through }, settings);
/** Closes through a day, from wherever it stands, or opens everything that the tests use. */
const closeThrough = async (day: string) => {
  const stands = await closedThrough();
  if (stands !== null && stands > day) expectOk(await open(finance.user, dayAfter(day), stands), `open again down to ${day}`);
  else if (stands !== day) expectOk(await close(finance.user, day), `close through ${day}`);
  expect(await closedThrough()).toBe(day);
};
const openAll = () => closeThrough('2020-12-31');
const shift = (day: string, by: number) => new Date(Date.parse(day) + by * 86_400_000).toISOString().slice(0, 10);
const dayAfter = (day: string) => shift(day, 1);

const book = (person: Person, project: string, day: string, hours = 8) => person.user.call('POST', '/data/psa_time_entry', { psa_project: project, entry_date: day, hours });
const booked = async (person: Person, project: string, day: string, hours = 8) => {
  const { data } = expectOk(await book(person, project, day, hours), `book ${day}`);
  return (data.record ?? data).id as string;
};
const change = (who: User, entry: string, values: Record<string, unknown>) => who.call('PATCH', `/data/psa_time_entry/${entry}`, values);
const entry = async (id: string) =>
  (await app.database.query<{ day: string; hours: string; notes: string | null }>(`select entry_date::text as day, hours, notes from psa_time_entry where id = '${id}'`)).map((row) => [row.day.slice(0, 10), Number(row.hours), row.notes])[0];
const sheetOf = async (person: Person, project: string) =>
  (await app.database.query<{ id: string }>(`select id from psa_timesheet where psa_project = '${project}' and owner_id = '${person.id}'`))[0].id;
const sheet = async (id: string) =>
  (await app.database.query<{ status: string; approver: string | null; sent_back_reason: string | null }>(`select status, approver, sent_back_reason from psa_timesheet where id = '${id}'`))[0];
const submit = (person: Person, id: string) => person.user.call('PATCH', `/data/psa_timesheet/${id}`, { status: 'submitted' });
const decide = async (who: User, id: string, decision: 'approve' | 'reject') => {
  const [request] = await app.database.query<{ id: string }>(`select id from sys_approval_request where record_id = '${id}' and status = 'pending'`);
  return who.call('POST', `/approvals/requests/${request.id}/${decision}`, { comment: 'test' });
};
/** Submits a timesheet and has it approved. */
const approved = async (person: Person, id: string, by = manager) => {
  expectOk(await submit(person, id), 'submit');
  expectOk(await decide(by.user, id, 'approve'), 'approve');
  expect((await sheet(id)).status).toBe('approved');
};
const sendBack = (who: User, id: string, reason: unknown = 'Wrong day') => who.action('psa_timesheet', 'send_back', { reason }, id);
const said = ({ status, code, message }: Answer) => [status, code, message];
const closedFor = (day: string, closed: string) => [
  409, 'RECORD_LOCKED',
  `Time is closed through ${closed}, so hours on ${day} can no longer be added, changed, moved or deleted. Enter them on a later day, or ask a project accountant to open that day again.`,
];

// Example 26 of docs/phases/02/examples.md, a year earlier: a day in the future cannot be closed.
test('example 26: of a draft week, the closed Tuesday stays and the open Thursday changes, and it is submitted and approved, but not sent back', async () => {
  await openAll();
  const ana = team[0];
  const project = await staffedProject(app, manager, [ana], 'Example 26');
  const tuesday = await booked(ana, project.id, '2026-03-31');
  const thursday = await booked(ana, project.id, '2026-04-02');
  await closeThrough('2026-03-31');

  expect(said(await change(ana.user, tuesday, { hours: 5 }))).toEqual(closedFor('2026-03-31', '2026-03-31'));
  expect(await entry(tuesday)).toEqual(['2026-03-31', 8, null]);
  expectOk(await change(ana.user, thursday, { hours: 5 }), 'change Thursday');
  expect(await entry(thursday)).toEqual(['2026-04-02', 5, null]);

  const id = await sheetOf(ana, project.id);
  await approved(ana, id);
  expect(said(await sendBack(manager.user, id))).toEqual([
    409, 'RECORD_LOCKED', 'Time is closed through 2026-03-31, and this timesheet has hours on 2026-03-31, so it stays approved. A project accountant can open that day again.',
  ]);
  expect(await sheet(id)).toMatchObject({ status: 'approved', sent_back_reason: null });
});

describe('up to the closed day, hours stay as they are', () => {
  const closed = '2026-05-05'; // a Tuesday
  let project: { id: string };
  let person: Person;
  let inside: string;
  let after: string;
  beforeAll(async () => {
    await openAll();
    person = team[1];
    project = await staffedProject(app, manager, [person], 'Closed');
    inside = await booked(person, project.id, '2026-05-05');
    after = await booked(person, project.id, '2026-05-06');
    await closeThrough(closed);
  });
  const all = () => app.database.query(`select id, entry_date::text, hours, notes, not_billable, psa_project, psa_timesheet, owner_id, updated_at::text from psa_time_entry where psa_project = '${project.id}' order by id`);

  test.each([
    ['are not added', () => book(person, project.id, '2026-05-05'), '2026-05-05'],
    ['are not added to a week that has no timesheet yet', () => book(person, project.id, '2026-04-20'), '2026-04-20'],
    ['are not changed', () => change(person.user, inside, { hours: 1 }), '2026-05-05'],
    ['keep their notes', () => change(person.user, inside, { notes: 'Changed' }), '2026-05-05'],
    ['stay billable or not', () => change(person.user, inside, { not_billable: true }), '2026-05-05'],
    ['are not moved to an open day', () => change(person.user, inside, { entry_date: '2026-05-07' }), '2026-05-05'],
    ['are not moved there from an open day', () => change(person.user, after, { entry_date: '2026-05-04' }), '2026-05-04'],
    ['are not deleted', () => person.user.call('DELETE', `/data/psa_time_entry/${inside}`), '2026-05-05'],
  ] as [string, () => Promise<Answer>, string][])('they %s', async (_, write, day) => {
    const before = await all();
    expect(said(await write())).toEqual(closedFor(day, closed));
    expect(await all()).toEqual(before);
  });

  test('also not by an administrator, a project accountant, an import, or several in one call', async () => {
    const before = await all();
    for (const who of [app.owner, finance.user, lead.user]) {
      expect((await change(who, inside, { hours: 1 })).ok, who.email).toBe(false);
      expect((await who.call('DELETE', `/data/psa_time_entry/${inside}`)).ok, who.email).toBe(false);
    }
    const row = { psa_project: project.id, entry_date: '2026-05-04', hours: 1 };
    const { data } = expectOk(await person.user.call('POST', '/data/psa_time_entry/import', { format: 'json', rows: [row] }), 'import');
    expect([data.ok, data.results[0].error]).toEqual([0, expect.stringContaining(`Time is closed through ${closed}`)]);
    const mixed = expectOk(await person.user.call('POST', '/data/psa_time_entry/import', { format: 'json', rows: ['2026-05-07', '2026-05-05', '2026-05-08'].map((day) => ({ ...row, entry_date: day })) }), 'import closed and open days');
    expect(mixed.data.results.map((one: { ok: boolean }) => one.ok)).toEqual([true, false, true]);
    for (const { id } of await app.database.query<{ id: string }>(`select id from psa_time_entry where psa_project = '${project.id}' and entry_date >= '2026-05-07'`)) {
      expectOk(await person.user.call('DELETE', `/data/psa_time_entry/${id}`), 'delete what came in');
    }
    const entryPath = '/data/psa_time_entry';
    for (const [path, body] of [
      [`${entryPath}/createMany`, [row]],
      [`${entryPath}/updateMany`, { records: [{ id: inside, data: { hours: 1 } }] }],
      [`${entryPath}/batch`, { operation: 'update', records: [{ id: inside, data: { hours: 1 } }] }],
      ['/batch', { operations: [{ object: 'psa_time_entry', action: 'update', id: inside, data: { hours: 1 } }] }],
      [`${entryPath}/${inside}/clone`, {}],
    ] as [string, unknown][]) await person.user.call('POST', path, body);
    expect(await all()).toEqual(before);
  });

  test('they stay with their timesheet, which is neither deleted nor moved to another project', async () => {
    const other = await staffedProject(app, manager, [person], 'Closed, another');
    const id = await sheetOf(person, project.id);
    const before = await all();
    expect(said(await person.user.call('DELETE', `/data/psa_timesheet/${id}`))).toEqual(closedFor('2026-05-05', closed));
    expect(said(await person.user.call('PATCH', `/data/psa_timesheet/${id}`, { psa_project: other.id }))).toEqual(closedFor('2026-05-05', closed));
    expect(await all()).toEqual(before);
    expect(await sheetOf(person, project.id)).toBe(id);
  });

  test('what was deleted before does not come back from the recycle bin', async () => {
    await openAll();
    // An administrator alone restores, and this one created the timesheet, which stays for the hours of another day.
    const back = await staffedProject(app, manager, [person], 'Closed, brought back');
    await app.owner.create('psa_timesheet', { psa_project: back.id, owner_id: person.id, period_start: '2026-04-13', period_end: '2026-04-19' });
    await booked(person, back.id, '2026-04-14', 2);
    const gone = await booked(person, back.id, '2026-04-15', 2);
    const { data } = expectOk(await person.user.call('DELETE', `/data/psa_time_entry/${gone}`), 'delete');
    await closeThrough(closed);
    const answer = await app.owner.call('POST', `/data/psa_time_entry/recycle-bin/${data.recycleBinEntryId}/restore`);
    expect(said(answer)).toEqual(closedFor('2026-04-15', closed));
    expect(await entry(gone)).toBeUndefined();
  });

  test('a day later they are added, changed, moved and deleted as before', async () => {
    expectOk(await person.user.call('DELETE', `/data/psa_time_entry/${after}`), 'delete what is there');
    const id = await booked(person, project.id, '2026-05-06', 1);
    expectOk(await change(person.user, id, { hours: 2, notes: 'More' }), 'change');
    expectOk(await change(person.user, id, { entry_date: '2026-05-07' }), 'move');
    expect(await entry(id)).toEqual(['2026-05-07', 2, 'More']);
    expectOk(await person.user.call('DELETE', `/data/psa_time_entry/${id}`), 'delete');
  });

  test('a rejected week is corrected once an earlier day is set', async () => {
    const id = await sheetOf(person, project.id);
    expectOk(await submit(person, id), 'submit');
    expectOk(await decide(manager.user, id, 'reject'), 'reject');
    expectOk(await person.user.call('PATCH', `/data/psa_timesheet/${id}`, { status: 'draft' }), 'back to draft');
    expect((await change(person.user, inside, { hours: 7 })).ok).toBe(false);
    await closeThrough('2026-05-04');
    expectOk(await change(person.user, inside, { hours: 7 }), 'correct');
    await closeThrough(closed);
    expect(await entry(inside)).toEqual(['2026-05-05', 7, null]);
  });
});

describe('the day', () => {
  /** As `en-CA` writes it: 2026-03-31. The server of these tests keeps the time zone of its company, which is UTC. */
  const today = () => new Date().toISOString().slice(0, 10);

  test('is changed by a project accountant alone, and by nobody in any other way', async () => {
    await closeThrough('2026-06-10');
    for (const who of [team[0].user, manager.user, lead.user, app.owner]) {
      for (const answer of [await close(who, '2026-06-20'), await open(who, '2026-06-01', '2026-06-10')]) expect([answer.ok, answer.status], who.email).toEqual([false, 403]);
      await who.call('PATCH', `/data/psa_settings/${settings}`, { closed_through: '2026-06-20' });
      expect(await closedThrough(), who.email).toBe('2026-06-10');
    }
    // A project accountant too has to look first at what is still waiting, or at what opens again.
    await finance.user.call('PATCH', `/data/psa_settings/${settings}`, { closed_through: '2026-06-01' });
    for (const who of [finance.user, app.owner]) {
      await who.call('POST', '/data/psa_settings/import', { format: 'json', rows: [{ id: settings, closed_through: '2026-06-01' }], writeMode: 'update', matchFields: ['id'] });
      expect((await who.call('POST', '/data/psa_settings', { name: 'Another' })).ok).toBe(false);
      expect((await who.call('DELETE', `/data/psa_settings/${settings}`)).ok).toBe(false);
    }
    expect(await closedThrough()).toBe('2026-06-10');
    expect(await app.database.query('select id from psa_settings')).toHaveLength(1);
  });

  test('is yesterday at the latest', async () => {
    await closeThrough('2026-06-10');
    for (const day of [today(), dayAfter(today()), '2030-01-01', '', 'soon']) {
      const answer = await close(finance.user, day);
      expect([day, answer.ok, answer.status]).toEqual([day, false, 400]);
      expect(await closedThrough()).toBe('2026-06-10');
    }
    expect((await finance.user.action('psa_settings', 'close_time', { day: '2026-06-20' }, settings)).ok, 'without having seen what waits').toBe(false);
    expect((await close(finance.user, today())).message).toBe('Time can be closed through yesterday at the latest.');
    expectOk(await close(finance.user, shift(today(), -1)), 'close through yesterday');
    expect(await closedThrough()).toBe(shift(today(), -1));
  });

  test('moves back only for who names the days that open again, as they stand', async () => {
    await closeThrough('2026-06-10');
    expect(said(await close(finance.user, '2026-06-01'))).toEqual([400, 'VALIDATION_FAILED', 'Time is already closed through 2026-06-10. To open days again, choose Open Time Again.']);
    expect((await open(finance.user, '2026-06-02', '2026-06-09')).code).toBe('CONCURRENT_UPDATE'); // somebody has closed another day since
    expect((await finance.user.action('psa_settings', 'open_time_again', { from: '2026-06-02' }, settings)).ok).toBe(false);
    expect((await open(finance.user, '2026-06-11', '2026-06-10')).status).toBe(400);
    expect(await closedThrough()).toBe('2026-06-10');
    expectOk(await open(finance.user, '2026-06-02', '2026-06-10'), 'open again');
    expect(await closedThrough()).toBe('2026-06-01');
  });

  test('is chosen with a look at what is not approved yet', async () => {
    const project = await staffedProject(app, manager, [team[1]], 'What waits');
    await openAll();
    const weeks: Record<string, string> = {};
    for (const [n, status] of ['draft', 'submitted', 'rejected', 'approved', 'later'].entries()) {
      const { id } = await team[1].user.create('psa_timesheet', { psa_project: project.id, period_start: shift('2026-06-01', n * 7), period_end: shift('2026-06-07', n * 7) });
      weeks[id] = status;
      if (['submitted', 'rejected', 'approved'].includes(status)) await booked(team[1], project.id, shift('2026-06-01', n * 7), 1);
      if (['submitted', 'rejected', 'approved'].includes(status)) expectOk(await submit(team[1], id), 'submit');
      if (status === 'rejected') expectOk(await decide(manager.user, id, 'reject'), 'reject');
      if (status === 'approved') expectOk(await decide(manager.user, id, 'approve'), 'approve');
    }
    const { url } = (CloseTimeAction as { preflight: { read: { url: string } } }).preflight.read;
    const { data } = expectOk(await finance.user.call('GET', url.replace('/api/v1', '').replace('${param.day}', '2026-06-28')), 'what the dialog reads');
    expect(data.records.map((one: { id: string }) => weeks[one.id]).filter(Boolean)).toEqual(['draft', 'submitted', 'rejected']);
  });

  test('and the other settings stay as the company set them when a server starts', async () => {
    await closeThrough('2026-06-10');
    expectOk(await finance.user.call('PATCH', `/data/psa_settings/${settings}`, { estimate_old_after: 30 }), 'set');
    await app.kill(await app.startAnother());
    expect((await app.database.query<{ n: string }>('select estimate_old_after as n from psa_settings')).map(({ n }) => Number(n))).toEqual([30]);
    expect(await closedThrough()).toBe('2026-06-10');
  });

  test('stands in the history with who changed it', async () => {
    await closeThrough('2026-06-10');
    expectOk(await close(finance.user, '2026-06-12'), 'close');
    const { data } = expectOk(await team[0].user.call('POST', '/data/sys_activity/query', { where: { record_id: settings }, orderBy: [{ field: 'timestamp', order: 'desc' }], limit: 1 }), 'history');
    const [last] = data.records;
    expect(last.actor_id ?? last.user_id ?? last).toBe(finance.id);
    const { old, new: after } = JSON.parse(last.metadata);
    expect([old.closed_through, after.closed_through].map((day) => String(day).slice(0, 10))).toEqual(['2026-06-10', '2026-06-12']);
  });
});

describe('an approved timesheet is sent back', () => {
  let day = '2026-08-03'; // a Monday; each test takes a week of its own
  const week = async (name: string, person: Person, by = manager) => {
    day = shift(day, 7);
    const project = await staffedProject(app, by, person === by ? [] : [person], name);
    const first = await booked(person, project.id, day);
    const id = await sheetOf(person, project.id);
    return { project, id, entry: first, day };
  };
  const costOf = async (project: string) => Number((await app.database.query<{ cost: string }>(`select actual_labor_cost as cost from psa_project_cost where psa_project = '${project}'`))[0].cost);
  beforeAll(openAll);

  test.each([['the project manager', () => manager], ['a project director', () => lead]] as [string, () => Person][])(
    'by %s, with a reason: the person reads it, corrects the hours and submits them again', async (name, by) => {
      const person = team[2];
      const { project, id, entry: hours } = await week(`Sent back by ${name}`, person);
      await approved(person, id);
      expect(await costOf(project.id)).toBe(400); // 8 hours at 50
      expect((await change(person.user, hours, { hours: 6 })).ok).toBe(false);
      for (const reason of [null, '', '   ']) expect((await sendBack(by().user, id, reason)).status).toBe(400);
      expect((await sheet(id)).status).toBe('approved');

      expectOk(await sendBack(by().user, id, 'Friday belongs to another project'), 'send back');
      expect(await sheet(id)).toEqual({ status: 'draft', approver: null, sent_back_reason: 'Friday belongs to another project' });
      expect(await costOf(project.id)).toBe(0);
      const told = () => app.database.query<{ n: string }>(
        `select title || ' ' || body_md as n from sys_inbox_message where user_id = '${person.id}' and body_md like '%Friday belongs to another project%' and title like '%${name}%'`,
      );
      await expect.poll(async () => (await told()).length).toBe(1);

      expectOk(await change(person.user, hours, { hours: 6 }), 'correct');
      expectOk(await submit(person, id), 'submit again');
      expect(await sheet(id)).toEqual({ status: 'submitted', approver: manager.id, sent_back_reason: null });
      expectOk(await decide(manager.user, id, 'approve'), 'approve again');
      expect(await costOf(project.id)).toBe(300);
    },
  );

  test('not by its owner, in no way', async () => {
    const own = await week('Own hours', manager);
    await approved(manager, own.id, lead);
    expect(said(await sendBack(manager.user, own.id))).toEqual([403, 'FORBIDDEN', 'Nobody sends back their own hours, or those that they entered for somebody else. Ask a project director.']);
    const { id } = await week('Of a member', team[2]);
    await approved(team[2], id);
    expect((await sendBack(team[2].user, id)).status).toBe(403);
    for (const values of [{ status: 'draft' }, { status: 'draft', sent_back_reason: 'Mine' }, { status: 'submitted' }, { status: 'rejected' }]) {
      for (const who of [team[2].user, app.owner]) expect((await who.call('PATCH', `/data/psa_timesheet/${id}`, values)).ok, JSON.stringify(values)).toBe(false);
    }
    expect((await sendBack(app.owner, own.id)).status, 'an administrator, while there is a project director').toBe(403);
    for (const one of [own.id, id]) expect(await sheet(one)).toMatchObject({ status: 'approved', sent_back_reason: null });
  });

  test('not by a former manager, a teammate, a project accountant or an administrator', async () => {
    const { project, id } = await week('Former manager', team[2]);
    await approved(team[2], id);
    await inPeople(app, next);
    await lead.user.create('psa_project_member', { psa_project: project.id, person: next.id, responsibility: 'project_manager', psa_project_job: project.job });
    const [{ id: staffing }] = await app.database.query<{ id: string }>(`select id from psa_project_member where psa_project = '${project.id}' and person = '${manager.id}'`);
    expectOk(await lead.user.call('DELETE', `/data/psa_project_member/${staffing}`), 'the manager leaves');
    expect(await app.database.query(`select project_manager from psa_project where id = '${project.id}'`)).toEqual([{ project_manager: next.id }]);

    expect((await sendBack(manager.user, id)).status, 'who no longer finds it').toBe(404);
    expect(said(await sendBack(app.owner, id))).toEqual([403, 'FORBIDDEN', "Only the project's manager or a project director sends this timesheet back."]);
    for (const who of [team[3].user, finance.user, app.owner]) expect((await sendBack(who, id)).ok, who.email).toBe(false);
    expect(await sheet(id)).toMatchObject({ status: 'approved', sent_back_reason: null });
    expectOk(await sendBack(lead.user, id), 'a project director does');
  });

  test('with no manager and no project director left, by an administrator who did not enter it, and by nobody else', async () => {
    const [user] = await app.users(1, 'admin_full_access');
    const [member] = await app.database.query<{ id: string; organization_id: string }>(
      `select m.id, m.organization_id from sys_member m join sys_user u on u.id = m.user_id where u.email = '${user.email}'`,
    );
    expectOk(await app.owner.call('POST', '/auth/organization/update-member-role', { memberId: member.id, organizationId: member.organization_id, role: 'admin' }), 'make them an administrator');
    // The only project director manages this project, and an administrator has entered the week for them.
    const project = await staffedProject(app, lead, [], 'Nobody left');
    const { id } = await app.owner.create('psa_timesheet', { psa_project: project.id, owner_id: lead.id, period_start: '2026-03-02', period_end: '2026-03-08' });
    await app.owner.create('psa_time_entry', { psa_timesheet: id, psa_project: project.id, entry_date: '2026-03-04', hours: 8 });
    expectOk(await submit(lead, id), 'submit');
    expectOk(await decide(user, id, 'approve'), 'approve');
    for (const who of [lead.user, app.owner]) expect(said(await sendBack(who, id)), who.email).toEqual([403, 'FORBIDDEN', 'Nobody sends back their own hours, or those that they entered for somebody else. Ask a project director.']);
    for (const who of [manager.user, team[2].user, finance.user]) expect((await sendBack(who, id)).ok, who.email).toBe(false);
    expect(await sheet(id)).toMatchObject({ status: 'approved', sent_back_reason: null });
    expectOk(await sendBack(user, id), 'the other administrator does');
    expect((await sheet(id)).status).toBe('draft');

    // No project director at all, but a manager who may.
    const { id: managed } = await week('The manager is left', team[2]);
    await approved(team[2], managed);
    const [{ id: position }] = await app.database.query<{ id: string }>(`select id from sys_user_position where user_id = '${lead.id}' and position = 'psa_delivery_lead'`);
    expectOk(await app.owner.call('DELETE', `/data/sys_user_position/${position}`), 'no project director');
    expect((await sendBack(user, managed)).status, 'an administrator, while there is a manager').toBe(403);
    expectOk(await app.owner.call('POST', '/data/sys_user_position', { user_id: lead.id, position: 'psa_delivery_lead' }), 'a project director again');
  });

  test.each([['Closed', ['completed', 'closed']], ['Cancelled', ['cancelled']]])('not on a %s project, where it could not be submitted again', async (name, steps) => {
    const { project, id } = await week(`Over, ${name}`, team[2]);
    await approved(team[2], id);
    for (const status of steps) expectOk(await manager.user.call('PATCH', `/data/psa_project/${project.id}`, { status }), status);
    expect(said(await sendBack(manager.user, id))).toEqual([409, 'RECORD_LOCKED', 'The project is Closed or Cancelled and takes no timesheets any more, so this one stays approved.']);
    expect(await sheet(id)).toMatchObject({ status: 'approved', sent_back_reason: null });
  });

  test('with a reason that fits', async () => {
    const { id } = await week('Long reason', team[2]);
    await approved(team[2], id);
    expect((await sendBack(manager.user, id, 'x'.repeat(1001))).status).toBe(400);
    expectOk(await sendBack(manager.user, id, 'x'.repeat(1000)), 'a thousand characters');
  });

  test('not a draft, a submitted or a rejected one', async () => {
    const { id } = await week('Not approved', team[2]);
    const refused = async (status: string) => {
      expect((await sheet(id)).status).toBe(status);
      expect((await sendBack(lead.user, id)).code).toBe('RECORD_LOCKED');
      expect(await sheet(id)).toMatchObject({ status, sent_back_reason: null });
    };
    await refused('draft');
    expectOk(await submit(team[2], id), 'submit');
    await refused('submitted');
    expectOk(await decide(manager.user, id, 'reject'), 'reject');
    await refused('rejected');
    expectOk(await team[2].user.call('PATCH', `/data/psa_timesheet/${id}`, { status: 'draft' }), 'opened again by the person');
    await new Promise((done) => setTimeout(done, 1_000));
    expect(await app.database.query(`select id from sys_inbox_message where user_id = '${team[2].id}' and title like 'Your timesheet was sent back: %Not approved%'`), 'nobody sent it back').toEqual([]);
  });

  test('not with hours on a closed day, until that day is open again', async () => {
    const { id, day: monday } = await week('Closed since', team[2]);
    await approved(team[2], id);
    await closeThrough(monday);
    expect((await sendBack(manager.user, id)).code).toBe('RECORD_LOCKED');
    await closeThrough(shift(monday, -1)); // the week of the timesheet is open from its first hours on
    expectOk(await sendBack(manager.user, id), 'send back');
    await openAll();
  });
});

describe('at the same moment', () => {
  /** Holds something as somebody does whose change takes long, until `during` is over. */
  const whileHeld = (sql: string, during: () => Promise<void>) => app.database.atOnce(async (database) => {
    await database.query(sql);
    await during();
  });
  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
  const pending = async (answer: Promise<Answer>) => (await Promise.race([answer, wait(1_500)])) === undefined;

  /** Each way to write hours, on a week of September 2026 that has an entry already. */
  const writes: [string, (project: string, other: string, id: string, entry: string) => Promise<Answer>, string][] = [
    ['a booking', (project) => book(team[4], project, '2026-09-03', 3), '2026-09-03'],
    ['a change', (_, __, ___, id) => change(team[4].user, id, { hours: 3 }), '2026-09-01'],
    ['a deletion', (_, __, ___, id) => team[4].user.call('DELETE', `/data/psa_time_entry/${id}`), '2026-09-01'],
    ['the deletion of a timesheet', (_, __, id) => team[4].user.call('DELETE', `/data/psa_timesheet/${id}`), '2026-09-01'],
    ['the move of a timesheet', (_, other, id) => team[4].user.call('PATCH', `/data/psa_timesheet/${id}`, { psa_project: other }), '2026-09-01'],
  ];
  const before = async (name: string) => {
    await openAll();
    const project = await staffedProject(app, manager, [team[4]], name);
    const other = await staffedProject(app, manager, [team[4]], `${name}, another`);
    const first = await booked(team[4], project.id, '2026-09-01', 1);
    return [project.id, other.id, await sheetOf(team[4], project.id), first] as const;
  };

  test.each(writes)('closing waits for %s that has looked already, and that is stored', async (name, write) => {
    const args = await before(`First ${name}`);
    let writing!: Promise<Answer>;
    let closing!: Promise<Answer>;
    // Rows can be held, and none written: it has looked at the day, and waits to write the timesheet or its total.
    await whileHeld('lock table psa_timesheet in share mode', async () => {
      writing = write(...args);
      await wait(1_000);
      closing = close(finance.user, '2026-09-10');
      expect(await pending(closing), 'the closing waits').toBe(true);
    });
    expectOk(await writing, name);
    expectOk(await closing, 'the closing after it');
    expect((await book(team[4], args[0], '2026-09-04')).code).toBe('RECORD_LOCKED');
  });

  test.each(writes)('%s that waits for a closing is refused by it', async (name, write, day) => {
    const args = await before(`Second ${name}`);
    let writing!: Promise<Answer>;
    let closing!: Promise<Answer>;
    await whileHeld(`select id from psa_settings where id = '${settings}' for update`, async () => {
      closing = close(finance.user, '2026-09-10');
      await wait(1_000);
      writing = write(...args);
      expect(await pending(writing)).toBe(true);
    });
    expectOk(await closing, 'close');
    expect(said(await writing)).toEqual(closedFor(day, '2026-09-10'));
    expect(await entry(args[3])).toEqual(['2026-09-01', 1, null]);
  });

  test.each([
    ['deleted', (id: string) => team[4].user.call('DELETE', `/data/psa_time_entry/${id}`)],
    ['moved on', (id: string) => change(team[4].user, id, { entry_date: '2026-09-04' })],
  ])('hours that are moved to a day and %s at once are judged by the day on which they are', async (name, write) => {
    const [, , , id] = await before(`At once ${name}`);
    let moving!: Promise<Answer>;
    let writing!: Promise<Answer>;
    await whileHeld(`select id from psa_time_entry where id = '${id}' for update`, async () => {
      moving = change(team[4].user, id, { entry_date: '2026-08-31' });
      await wait(1_000);
      writing = write(id); // knows the entry on the first of September
      expect(await pending(writing)).toBe(true);
    });
    expectOk(await moving, 'the first');
    expect(said(await writing).slice(0, 2), 'the second').toEqual([409, 'CONCURRENT_UPDATE']);
    expect((await entry(id))?.[0]).toBe('2026-08-31');
  });

  test('of hours that everybody books, changes and deletes while time is closed step by step, none on a closed day is later than its closing, and none that was accepted is missing', async () => {
    await openAll();
    const project = await staffedProject(app, manager, team, 'All at once');
    // What changes and goes stands on another project, since a job takes one entry a day.
    const before = await staffedProject(app, manager, team, 'All at once, before');
    const days = Array.from({ length: 20 }, (_, n) => shift('2026-10-05', n));
    const old = await Promise.all(team.map((person) => Promise.all(days.slice(0, 4).map((one) => booked(person, before.id, one, 1)))));
    const writes: { kind: string; day: string; id?: string; answer: Answer }[] = [];
    const closings = ['2026-10-06', '2026-10-09', '2026-10-14', '2026-10-20'];
    await Promise.all([
      (async () => {
        for (const one of closings) {
          await wait(150);
          expectOk(await close(finance.user, one), `close through ${one}`);
        }
      })(),
      ...team.map(async (person, n) => {
        for (const [at, one] of days.entries()) {
          const [answer, other] = await Promise.all([
            book(person, project.id, one, 2),
            at < 4 ? (at % 2 ? person.user.call('DELETE', `/data/psa_time_entry/${old[n][at]}`) : change(person.user, old[n][at], { hours: 3 })) : undefined,
          ]);
          writes.push({ kind: 'book', day: one, id: (answer.data?.record ?? answer.data)?.id, answer });
          if (other) writes.push({ kind: at % 2 ? 'delete' : 'change', day: one, id: old[n][at], answer: other });
        }
      }),
    ]);
    const refused = writes.filter(({ answer }) => !answer.ok);
    expect(refused.filter(({ answer }) => answer.code !== 'RECORD_LOCKED').map(({ answer }) => said(answer))).toEqual([]);
    expect([refused.length > 0, refused.length < writes.length], 'some came before the closing and some after').toEqual([true, true]);

    const stored = await app.database.query<{ id: string; day: string; hours: string; created: string; updated: string }>(
      `select id, entry_date::text as day, hours, created_at::timestamptz::text as created, updated_at::timestamptz::text as updated from psa_time_entry where psa_project in ('${project.id}', '${before.id}')`,
    );
    const hours = new Map(stored.map((row) => [row.id, Number(row.hours)]));
    for (const { kind, id, answer, day: one } of writes) {
      const expected = kind === 'book' ? 2 : kind === 'change' ? (answer.ok ? 3 : 1) : answer.ok ? undefined : 1;
      if (id) expect(hours.get(id), `${kind} on ${one}: ${answer.status}`).toBe(expected);
    }
    expect(stored.length, 'nothing that was refused').toBe(new Set([...old.flat(), ...writes.flatMap(({ answer, kind, id }) => (kind === 'book' && answer.ok ? [id] : []))]).size - writes.filter(({ kind, answer }) => kind === 'delete' && answer.ok).length);

    const history = await app.database.query<{ at: string; metadata: string }>(
      `select timestamp::timestamptz::text as at, metadata::text as metadata from sys_activity where record_id = '${settings}' order by timestamp`,
    );
    for (const one of closings) {
      const at = history.filter(({ metadata }) => String(JSON.parse(metadata).new?.closed_through).startsWith(one)).at(-1)!.at;
      const late = stored.filter((row) => row.day.slice(0, 10) <= one && Math.max(Date.parse(row.created), Date.parse(row.updated)) > Date.parse(at));
      expect(late, `later than the closing through ${one}`).toEqual([]);
    }
  });

  test('closing waits for a timesheet that is being sent back', async () => {
    await openAll();
    const project = await staffedProject(app, manager, [team[4]], 'Being sent back');
    await booked(team[4], project.id, '2026-09-01');
    const id = await sheetOf(team[4], project.id);
    await approved(team[4], id);
    let back!: Promise<Answer>;
    let closing!: Promise<Answer>;
    await whileHeld('lock table psa_timesheet in share mode', async () => {
      back = sendBack(manager.user, id);
      await wait(1_000);
      closing = close(finance.user, '2026-09-10');
      expect(await pending(closing), 'the closing waits').toBe(true);
    });
    expectOk(await back, 'send back');
    expectOk(await closing, 'the closing after it');
    expect((await sheet(id)).status).toBe('draft');
  });

  test('the project gets no other manager while who sends a timesheet back is looked at', async () => {
    await openAll();
    const project = await staffedProject(app, manager, [team[4]], 'Who sends it back');
    await booked(team[4], project.id, '2026-09-02');
    const id = await sheetOf(team[4], project.id);
    await approved(team[4], id);
    let back!: Promise<Answer>;
    await whileHeld(`select id from psa_settings where id = '${settings}' for update`, async () => {
      back = sendBack(manager.user, id);
      expect(await pending(back)).toBe(true);
      expect(await app.database.query(`select id from psa_project where id = '${project.id}' for no key update skip locked`), 'the project is held').toEqual([]);
      expect(await app.database.query(`select id from psa_timesheet where id = '${id}' for no key update skip locked`), 'the timesheet is held').toEqual([]);
    });
    expectOk(await back, 'send back');
  });

  test('a timesheet that is sent back while time is closed is a draft only if its hours are on open days', async () => {
    await openAll();
    for (let round = 0; round < 6; round += 1) {
      const monday = shift('2026-11-02', 7 * round);
      const person = team[round];
      const project = await staffedProject(app, manager, [person], `Round ${round}`);
      await booked(person, project.id, monday);
      const id = await sheetOf(person, project.id);
      await approved(person, id);
      const [back, closing] = await Promise.all([sendBack(manager.user, id), close(finance.user, monday)]);
      expectOk(closing, 'close');
      expect([back.ok ? 'sent back' : back.code, (await sheet(id)).status]).toEqual(back.ok ? ['sent back', 'draft'] : ['RECORD_LOCKED', 'approved']);
    }
  });

  test('two project accountants who close and open at once do not undo each other unseen', async () => {
    const [second] = await people(app, 1, 'psa_finance');
    await closeThrough('2026-11-30');
    const answers = await Promise.all([close(finance.user, '2026-12-10'), open(second.user, '2026-11-20', '2026-11-30')]);
    const stands = await closedThrough();
    if (answers[1].ok) expect([answers[0].ok, stands]).toEqual([true, '2026-12-10']);
    else expect([answers[0].ok, answers[1].code, stands]).toEqual([true, 'CONCURRENT_UPDATE', '2026-12-10']);
  });
});
