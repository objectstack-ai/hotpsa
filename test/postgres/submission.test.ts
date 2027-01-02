import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp } from '../kit/app';
import { daysOfEachTest } from '../kit/days';
import { people, staffedProject, type Person } from '../kit/people';

let app: RunningApp;
const dated = daysOfEachTest();
let manager: Person;
let next: Person; // manages a project after `manager`
let lead: Person;
let team: Person[];
let admin: Person;
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  [manager, next] = await people(app, 2, 'psa_project_manager');
  [lead] = await people(app, 1, 'psa_delivery_lead');
  team = await people(app, 6, 'psa_team_member');
  const [{ id }] = await app.database.query<{ id: string }>(`select id from sys_user where email = '${app.owner.email}'`);
  admin = { user: app.owner, id };
  // They manage projects here, and plan their revenue.
  expectOk(await admin.user.call('POST', '/data/sys_user_position', { user_id: id, position: 'psa_finance' }), 'assign Finance');
});
afterAll(() => app?.stop());

const record = (answer: Answer, doing: string) => {
  const { data } = expectOk(answer, doing);
  return data.record ?? data;
};
const post = (person: Person, entry: Record<string, unknown>) => person.user.call('POST', '/data/psa_time_entry', entry);
const book = (person: Person, project: string, day: string, hours = 8) => post(person, { psa_project: project, entry_date: day, hours });
const patchEntry = (person: Person, id: string, values: object) => person.user.call('PATCH', `/data/psa_time_entry/${id}`, values);
const patchSheet = (person: Person, id: string, values: object) => person.user.call('PATCH', `/data/psa_timesheet/${id}`, values);
const submit = (person: Person, id: string) => patchSheet(person, id, { status: 'submitted' });
const requestsOf = (sheet: string) =>
  app.database.query<{ id: string; status: string; payload_json: string }>(
    `select id, status, payload_json from sys_approval_request where record_id = '${sheet}' order by created_at, id`,
  );
const decide = async (person: Person, sheet: string, action: 'approve' | 'reject' | 'recall') => {
  const [request] = (await requestsOf(sheet)).filter((one) => one.status === 'pending');
  return person.user.call('POST', `/approvals/requests/${request.id}/${action}`, { comment: 'test' });
};
/** Everything that is stored of a timesheet and its entries, without who last touched it. */
const stored = async (sheet: string) => ({
  sheet: await app.database.query(`select status, owner_id, psa_project, period_start::text, period_end::text, notes, total_hours from psa_timesheet where id = '${sheet}'`),
  entries: await app.database.query(`select id, psa_project, entry_date::text, hours, notes, not_billable from psa_time_entry where psa_timesheet = '${sheet}' order by id`),
});

/** Every way to add, change, move or take away hours that stand on `sheet`, or to change it. `own` is an entry of whoever tries. */
const ways = (who: Person, sheet: string, project: string, elsewhere: string, entry: string, own?: { id: string; psa_timesheet: string }): Record<string, () => Promise<Answer>> => {
  const line = { psa_timesheet: sheet, psa_project: project, entry_date: dated('2026-03-05'), hours: 9 };
  return {
    'add an entry': () => post(who, line),
    'import an entry': () => who.user.call('POST', '/data/psa_time_entry/import', { format: 'json', rows: [line] }),
    'clone an entry': () => who.user.call('POST', `/data/psa_time_entry/${entry}/clone`, {}),
    'change the hours': () => patchEntry(who, entry, { hours: 12 }),
    'change what is billable': () => patchEntry(who, entry, { not_billable: true }),
    'move an entry to another week': () => patchEntry(who, entry, { entry_date: dated('2026-03-12') }),
    'move an entry to another project': () => patchEntry(who, entry, { psa_project: elsewhere }),
    'delete an entry': () => who.user.call('DELETE', `/data/psa_time_entry/${entry}`),
    ...(own && {
      'move an entry of their own onto it': () => patchEntry(who, own.id, { psa_timesheet: sheet }),
      'move an entry onto a timesheet of their own': () => patchEntry(who, entry, { psa_timesheet: own.psa_timesheet }),
      'clone an entry of their own onto it': () => who.user.call('POST', `/data/psa_time_entry/${own.id}/clone`, { overrides: { psa_timesheet: sheet } }),
    }),
    'write its notes': () => patchSheet(who, sheet, { notes: 'changed' }),
    'move it to another project': () => patchSheet(who, sheet, { psa_project: elsewhere }),
    'change its period': () => patchSheet(who, sheet, { period_end: dated('2026-03-07') }),
    'take it over': () => patchSheet(who, sheet, { owner_id: who.id }),
    'set it to Draft': () => patchSheet(who, sheet, { status: 'draft' }),
    'set it to Approved': () => patchSheet(who, sheet, { status: 'approved' }),
    'delete it': () => who.user.call('DELETE', `/data/psa_timesheet/${sheet}`),
  };
};
/** An administrator can write to the notes, and decides what no approval is waiting for. */
const ADMIN_MAY = ['write its notes', 'set it to Draft'];
const nobodyChanges = async (who: [string, Person, { id: string; psa_timesheet: string }?][], sheet: string, project: string, elsewhere: string, entry: string) => {
  const before = await stored(sheet);
  for (const [name, person, own] of who) {
    for (const [way, go] of Object.entries(ways(person, sheet, project, elsewhere, entry, own))) {
      if (name.includes('administrator') && ADMIN_MAY.includes(way)) continue;
      const answer = await go();
      // An import answers with what became of each of its rows.
      if (way === 'import an entry' && answer.ok) expect(answer.data, `${name}: ${way}`).toMatchObject({ ok: 0, errors: 1 });
      // Nobody at all changes the days of a timesheet, which is a 400.
      else expect(['set it to Approved', 'change its period'].includes(way) ? [400, 403, 404, 409] : [403, 404, 409], `${name}: ${way} ${answer.status}`).toContain(answer.status);
      expect(await stored(sheet), `${name}: ${way}`).toEqual(before);
    }
  }
};

describe('only the person changes their hours and their timesheet; the approver reads and decides', () => {
  test.each([['a project manager', () => manager], ['a delivery lead', () => lead]] as const)('with %s as the approver', async (title, whom) => {
    const boss = whom();
    const project = await staffedProject(app, boss, team, `Of ${title}`);
    const elsewhere = await staffedProject(app, boss, team, `Another of ${title}`);
    const entry = record(await book(team[0], project.id, dated('2026-03-04')), 'book');
    const sheet = entry.psa_timesheet;
    const [bossOwn, mateOwn] = [boss, team[1]].map((person) => book(person, project.id, dated('2026-03-04')));
    const others: Parameters<typeof nobodyChanges>[0] = [
      ['approver', boss, record(await bossOwn, 'book')],
      ['teammate', team[1], record(await mateOwn, 'book')],
      ['other manager', next],
      ['other lead', lead],
    ];
    for (const end of ['draft', 'reject', 'approve'] as const) {
      if (end !== 'draft') {
        expectOk(await submit(team[0], sheet), 'submit');
        await nobodyChanges(others.slice(0, 1), sheet, project.id, elsewhere.id, entry.id); // while it waits
        expectOk(await decide(boss, sheet, end), end);
        expect((await boss.user.call('GET', `/data/psa_timesheet/${sheet}`)).status).toBe(200);
      }
      await nobodyChanges(others, sheet, project.id, elsewhere.id, entry.id);
      if (end !== 'reject') continue;
      // By the rights alone already, so that the app does not offer them to edit it.
      expect((await patchSheet(boss, sheet, { notes: 'changed' })).code).toBe('PERMISSION_DENIED');
      // The person corrects what was rejected, and it goes the same way again.
      expectOk(await patchEntry(team[0], entry.id, { hours: 6 }), 'correct');
      expectOk(await book(team[0], project.id, dated('2026-03-05'), 2), 'add');
      expectOk(await patchSheet(team[0], sheet, { status: 'draft' }), 'open again');
    }
  });

  test('who managed the project before changes nothing either', async () => {
    const project = await staffedProject(app, manager, team, 'Handed over');
    const elsewhere = await staffedProject(app, manager, team, 'Kept');
    const entry = record(await book(team[0], project.id, dated('2026-03-04')), 'book');
    const own = record(await book(manager, project.id, dated('2026-03-04')), 'book');
    expectOk(await submit(team[0], entry.psa_timesheet), 'submit');
    expectOk(await decide(manager, entry.psa_timesheet, 'reject'), 'reject');
    expectOk(await lead.user.call('PATCH', `/data/psa_project/${project.id}`, { project_manager: next.id }), 'hand over');
    await nobodyChanges([['former manager', manager, own], ['new manager', next]], entry.psa_timesheet, project.id, elsewhere.id, entry.id);
  });

  test('also when the person has shared the timesheet with them', async () => {
    const project = await staffedProject(app, manager, team, 'Shared');
    const elsewhere = await staffedProject(app, manager, team, 'Shared elsewhere');
    const entry = record(await book(team[0], project.id, dated('2026-03-04')), 'book');
    const own = [];
    for (const person of [manager, team[1]]) {
      own.push(record(await book(person, project.id, dated('2026-03-04')), 'book'));
      const share = { recipientType: 'user', recipientId: person.id, accessLevel: 'edit' };
      expectOk(await team[0].user.call('POST', `/data/psa_timesheet/${entry.psa_timesheet}/shares`, share), 'share');
    }
    const answer = await patchEntry(team[1], entry.id, { hours: 12 });
    expect([answer.status, answer.code, answer.message]).toEqual([403, 'FORBIDDEN', 'Hours are entered and changed only by the person who worked them.']);
    // What a project manager reads follows from the projects that they manage, and a share adds nothing to it: this is a draft.
    expect((await patchEntry(manager, entry.id, { hours: 12 })).status).toBe(404);
    await nobodyChanges([['approver', manager, own[0]], ['teammate', team[1], own[1]]], entry.psa_timesheet, project.id, elsewhere.id, entry.id);
  });
});

describe('an administrator enters hours for somebody else on a timesheet that they created for them', () => {
  const week = () => ({ period_start: dated('2026-03-02'), period_end: dated('2026-03-08') });
  const KEPT = 'Only the person and whoever created a timesheet enter and change its hours. Ask them, or choose New Timesheet for Somebody Else under My Timesheets, and add the hours there. Somebody else then approves it.';

  test('not on one that the person created, and the answer says what to do', async () => {
    const project = await staffedProject(app, admin, team, 'Created by the person');
    const entry = record(await book(team[0], project.id, dated('2026-03-04')), 'book');
    const own = record(await book(admin, project.id, dated('2026-03-04')), 'book');
    const elsewhere = await staffedProject(app, admin, team, 'Created by the person, elsewhere');
    const who: Parameters<typeof nobodyChanges>[0] = [['administrator', admin, own]];
    await nobodyChanges(who, entry.psa_timesheet, project.id, elsewhere.id, entry.id);
    const gone = record(await book(team[0], project.id, dated('2026-03-06'), 2), 'book');
    const bin = expectOk(await team[0].user.call('DELETE', `/data/psa_time_entry/${gone.id}`), 'delete').data.recycleBinEntryId;
    const before = await stored(entry.psa_timesheet);
    expect((await admin.user.call('POST', `/data/psa_time_entry/recycle-bin/${bin}/restore`, {})).status, 'restore').toBe(403);
    expect(await stored(entry.psa_timesheet)).toEqual(before);
    const empty = record(await team[0].user.call('POST', '/data/psa_timesheet', { psa_project: elsewhere.id, ...week() }), 'create');
    expect((await admin.user.call('DELETE', `/data/psa_timesheet/${empty.id}`)).status, 'delete one without hours').toBe(403);

    const line = await post(admin, { psa_timesheet: entry.psa_timesheet, psa_project: project.id, entry_date: dated('2026-03-05'), hours: 1 });
    expect([line.status, line.code, line.message]).toEqual([403, 'FORBIDDEN', KEPT]);
    const move = await patchSheet(admin, entry.psa_timesheet, { psa_project: elsewhere.id });
    expect([move.status, move.code, move.message]).toEqual([403, 'FORBIDDEN',
      'Only the person and whoever created a timesheet delete it, or change its person or project. Ask them.']);
    const second = await admin.user.call('POST', '/data/psa_timesheet', { psa_project: project.id, owner_id: team[0].id, ...week() });
    expect([second.status, second.code]).toEqual([409, 'DUPLICATE_VALUE']);
    expect(second.message).toMatch(/^The person already has a timesheet for this project and week: .+ Ask them to add the hours\.$/);

    expectOk(await submit(team[0], entry.psa_timesheet), 'submit');
    await nobodyChanges(who, entry.psa_timesheet, project.id, elsewhere.id, entry.id); // while it waits
    expectOk(await decide(admin, entry.psa_timesheet, 'reject'), 'reject');
    await nobodyChanges(who, entry.psa_timesheet, project.id, elsewhere.id, entry.id);
  });

  test('on one they created they add, import, change and delete, no other administrator does, and somebody else approves', async () => {
    const project = await staffedProject(app, admin, team, 'Created for them');
    const elsewhere = await staffedProject(app, admin, team, 'Created for them, elsewhere');
    const { id: sheet } = record(await admin.user.call('POST', '/data/psa_timesheet', { psa_project: project.id, owner_id: team[0].id, ...week() }), 'create');
    const line = (day: string, hours: number) => ({ psa_timesheet: sheet, psa_project: project.id, entry_date: day, hours });
    const entry = record(await post(admin, line(dated('2026-03-02'), 8)), 'add');
    const imported = await admin.user.call('POST', '/data/psa_time_entry/import', { format: 'json', rows: [line(dated('2026-03-03'), 7), line(dated('2026-03-04'), 6)] });
    expect(expectOk(imported, 'import').data).toMatchObject({ ok: 2, errors: 0 });
    expectOk(await patchEntry(admin, entry.id, { hours: 5 }), 'change');
    const wrong = record(await post(admin, line(dated('2026-03-05'), 1)), 'add');
    expectOk(await admin.user.call('DELETE', `/data/psa_time_entry/${wrong.id}`), 'delete');
    expect(record(await book(team[0], project.id, dated('2026-03-06'), 2), 'the person adds theirs').psa_timesheet).toBe(sheet);

    const [user] = await app.users(1, 'admin_full_access');
    const [other] = await app.database.query<{ id: string }>(`select id from sys_user where email = '${user.email}'`);
    await nobodyChanges([['other administrator', { user, id: other.id }]], sheet, project.id, elsewhere.id, entry.id);
    const refused = await patchEntry({ user, id: other.id }, entry.id, { hours: 12 });
    expect([refused.status, refused.code, refused.message]).toEqual([403, 'FORBIDDEN', KEPT]);

    expectOk(await submit(team[0], sheet), 'submit');
    expect((await decide(admin, sheet, 'approve')).status).toBe(403);
    expectOk(await decide(lead, sheet, 'approve'), 'approve');
    expect((await stored(sheet)).sheet).toMatchObject([{ status: 'approved' }]);
    expect(Number((await app.database.query<{ total_hours: string }>(`select total_hours from psa_timesheet where id = '${sheet}'`))[0].total_hours)).toBe(20);
  });
});

describe('hours stay with who entered them', () => {
  const week = () => ({ period_start: dated('2026-03-02'), period_end: dated('2026-03-08') });
  const sheetFor = async (project: string, person: Person) =>
    record(await admin.user.call('POST', '/data/psa_timesheet', { psa_project: project, owner_id: person.id, ...week() }), 'create').id as string;

  test('an entry leaves a timesheet that somebody else created only for another one that they created', async () => {
    const project = await staffedProject(app, admin, team, 'Entered by another');
    const elsewhere = await staffedProject(app, admin, team, 'Entered by another, elsewhere');
    const sheet = await sheetFor(project.id, team[0]);
    const entry = record(await post(admin, { psa_timesheet: sheet, psa_project: project.id, entry_date: dated('2026-03-03'), hours: 9 }), 'add');
    const own = record(await book(team[0], project.id, dated('2026-03-10'), 1), 'book');
    const before = await stored(sheet);
    for (const values of [{ entry_date: dated('2026-03-11') }, { entry_date: dated('2026-03-17') }, { psa_project: elsewhere.id }, { psa_timesheet: own.psa_timesheet, entry_date: dated('2026-03-11') }]) {
      const answer = await patchEntry(team[0], entry.id, values);
      expect([answer.status, answer.code, answer.message], JSON.stringify(values)).toEqual([403, 'FORBIDDEN',
        'Hours move only to a timesheet of the same person that the same user created. Delete this entry, and enter the hours again where they belong.']);
      expect(await stored(sheet)).toEqual(before);
    }
    expectOk(await patchEntry(team[0], entry.id, { entry_date: dated('2026-03-04') }), 'within the week');
    const moved = record(await patchEntry(admin, entry.id, { entry_date: dated('2026-03-17') }), 'move as who created it');
    expect(await app.database.query(`select owner_id, entered_by from psa_timesheet where id = '${moved.psa_timesheet}'`)).toEqual([{ owner_id: team[0].id, entered_by: admin.id }]);
    expectOk(await team[0].user.call('DELETE', `/data/psa_time_entry/${entry.id}`), 'delete');
    expectOk(await book(team[0], project.id, dated('2026-03-11'), 9), 'enter again');
  });

  test('hours never move to the timesheet of another person, also when one administrator created both', async () => {
    const project = await staffedProject(app, manager, team, 'From one to the other');
    const [from, to] = [await sheetFor(project.id, manager), await sheetFor(project.id, team[0])];
    const entry = record(await book(manager, project.id, dated('2026-03-03'), 9), 'book');
    expect(entry.psa_timesheet).toBe(from);
    const before = await stored(to);
    const answer = await patchEntry(admin, entry.id, { psa_timesheet: to });
    expect([answer.status, answer.code, answer.message]).toEqual([403, 'FORBIDDEN',
      'Hours move only to a timesheet of the same person that the same user created. Delete this entry, and enter the hours again where they belong.']);
    expect(await stored(to)).toEqual(before);
  });

  test('a timesheet changes its person only while it holds no hours', async () => {
    const project = await staffedProject(app, manager, team, 'Another person');
    const sheet = await sheetFor(project.id, manager);
    const entry = record(await book(manager, project.id, dated('2026-03-03'), 9), 'book');
    expect(entry.psa_timesheet).toBe(sheet);
    const answer = await patchSheet(admin, sheet, { owner_id: team[0].id });
    expect([answer.status, answer.code, answer.message]).toEqual([409, 'RECORD_LOCKED',
      'The person of a timesheet with hours on it cannot change. Delete the timesheet, and create one for the other person.']);
    expect((await patchSheet(manager, sheet, { owner_id: team[0].id })).status).toBe(403);
    // It goes with its last hours, and a new one has none yet.
    expectOk(await manager.user.call('DELETE', `/data/psa_time_entry/${entry.id}`), 'delete');
    expect((await stored(sheet)).sheet).toEqual([]);
    expectOk(await patchSheet(admin, await sheetFor(project.id, manager), { owner_id: team[0].id }), 'without hours');
  });
});

describe('what comes back from the recycle bin', () => {
  const week = () => ({ period_start: dated('2026-03-02'), period_end: dated('2026-03-08') });
  const remove = async (person: Person, object: string, id: string) => expectOk(await person.user.call('DELETE', `/data/${object}/${id}`), 'delete').data.recycleBinEntryId as string;
  const restore = (object: string, bin: string) => admin.user.call('POST', `/data/${object}/recycle-bin/${bin}/restore`, {});

  test('a timesheet comes back with its hours, and who created it', async () => {
    const project = await staffedProject(app, manager, [...team, admin], 'Restored');
    const created = record(await admin.user.call('POST', '/data/psa_timesheet', { psa_project: project.id, owner_id: team[1].id, ...week() }), 'create').id as string;
    expectOk(await post(admin, { psa_timesheet: created, psa_project: project.id, entry_date: dated('2026-03-04'), hours: 8 }), 'add');
    const theirs = record(await book(team[0], project.id, dated('2026-03-04')), 'book').psa_timesheet as string;
    const own = record(await book(admin, project.id, dated('2026-03-04')), 'book').psa_timesheet as string;
    for (const [person, sheet] of [[team[0], theirs], [admin, own], [admin, created]] as const) {
      const all = async () => ({ ...await stored(sheet), by: await app.database.query(`select entered_by, total_hours from psa_timesheet where id = '${sheet}'`) });
      const before = await all();
      expect(before.entries).toHaveLength(1);
      const bin = await remove(person, 'psa_timesheet', sheet);
      expect((await stored(sheet)).sheet).toEqual([]);
      expectOk(await restore('psa_timesheet', bin), 'restore');
      expect(await all()).toEqual(before);
    }
  });

  test('an entry comes back onto its timesheet only while person and project are those it was entered for', async () => {
    const project = await staffedProject(app, manager, team, 'Restored entry');
    const elsewhere = await staffedProject(app, manager, team, 'Restored entry, elsewhere');
    const changes = [{ owner_id: team[1].id }, { psa_project: elsewhere.id }];
    for (const [at, values] of changes.entries()) {
      const { id: sheet } = record(await admin.user.call('POST', '/data/psa_timesheet', { psa_project: project.id, owner_id: team[2 + at].id, ...week() }), 'create');
      const entry = record(await post(admin, { psa_timesheet: sheet, psa_project: project.id, entry_date: dated('2026-03-04'), hours: 5 }), 'add');
      const bin = await remove(admin, 'psa_time_entry', entry.id);
      // The timesheet went with its last hours, and comes back before them.
      expect([(await restore('psa_time_entry', bin)).code, (await stored(sheet)).sheet]).toEqual(['RESTORE_PARENT_IN_RECYCLE_BIN', []]);
      const { data } = expectOk(await admin.user.call('GET', '/data/psa_timesheet/recycle-bin'), 'the recycle bin');
      const gone = (data.entries ?? data.records ?? data).find((one: Record<string, unknown>) => (one.recordId ?? one.record_id) === sheet);
      expectOk(await restore('psa_timesheet', gone.id ?? gone.recycleBinEntryId), 'restore the timesheet');
      expectOk(await patchSheet(admin, sheet, values), 'change');
      const answer = await restore('psa_time_entry', bin);
      expect([answer.status, answer.code, answer.message], JSON.stringify(values)).toEqual([409, 'RECORD_LOCKED',
        'The timesheet of these hours now has another person, project or period, so they cannot be restored to it. Enter them again where they belong.']);
      expect((await stored(sheet)).entries).toEqual([]);
      expectOk(await patchSheet(admin, sheet, { owner_id: team[2 + at].id, psa_project: project.id, ...week() }), 'change back');
      expectOk(await restore('psa_time_entry', bin), 'restore');
      expect((await stored(sheet)).entries).toMatchObject([{ id: entry.id }]);
    }
  });
});

describe('what comes back from the recycle bin while something else happens', () => {
  const given = async (name: string) => {
    const project = await staffedProject(app, manager, team, name);
    const { id: sheet } = record(await admin.user.call('POST', '/data/psa_timesheet', { psa_project: project.id, owner_id: team[0].id, period_start: dated('2026-03-02'), period_end: dated('2026-03-08') }), 'create');
    const line = (day: string, hours: number) => post(admin, { psa_timesheet: sheet, psa_project: project.id, entry_date: day, hours });
    const entry = record(await line(dated('2026-03-04'), 5), 'add');
    expectOk(await line(dated('2026-03-05'), 3), 'add');
    const bin = expectOk(await admin.user.call('DELETE', `/data/psa_time_entry/${entry.id}`), 'delete').data.recycleBinEntryId;
    return { project: project.id as string, sheet: sheet as string, restore: () => admin.user.call('POST', `/data/psa_time_entry/recycle-bin/${bin}/restore`, {}) };
  };

  test('an entry does not come back onto a submitted or approved timesheet', async () => {
    const { sheet, restore } = await given('Restored too late');
    expectOk(await submit(team[0], sheet), 'submit');
    for (const end of ['submitted', 'approved']) {
      if (end === 'approved') expectOk(await decide(manager, sheet, 'approve'), 'approve');
      const before = await stored(sheet);
      if (end === 'submitted') {
        // While an approval waits, the platform keeps the timesheet closed. Without one, the app does.
        expect([(await restore()).status, await stored(sheet)]).toEqual([409, before]);
        await app.database.query(`update sys_approval_request set status = 'recalled' where record_id = '${sheet}'`);
      }
      const answer = await restore();
      if (end === 'submitted') await app.database.query(`update sys_approval_request set status = 'pending' where record_id = '${sheet}'`);
      expect([answer.status, answer.code, answer.message], end).toEqual([409, 'RECORD_LOCKED', end === 'approved'
        ? 'This timesheet has been approved, so its hours stay as they are.'
        : 'This timesheet has been submitted, so its hours cannot change. To correct them, recall it from its approval.']);
      expect(await stored(sheet), end).toEqual(before);
    }
  });

  test('an entry that waits for a timesheet which is deleted does not come back without it', async () => {
    const { project, sheet, restore } = await given('Restored onto nothing');
    let answers!: Promise<Answer[]>;
    await app.database.atOnce(async (database) => {
      await database.query(`select id from psa_timesheet where id = '${sheet}' for no key update`);
      const removed = admin.user.call('DELETE', `/data/psa_timesheet/${sheet}`);
      await new Promise((done) => setTimeout(done, 1_000));
      answers = Promise.all([removed, restore()]);
      await new Promise((done) => setTimeout(done, 1_000));
    });
    expect((await answers).map((answer) => [answer.status, answer.code])).toEqual([[200, undefined], [409, 'CONCURRENT_UPDATE']]);
    expect(await app.database.query(`select id from psa_time_entry where psa_project = '${project}'`)).toEqual([]);
  });

  test('its totals take the timesheet before the cost of the project', async () => {
    const { project, sheet, restore } = await given('Totals after it');
    let answer!: Promise<Answer>;
    await app.database.atOnce(async (database) => {
      await database.query(`select id from psa_project_cost where psa_project = '${project}' for no key update`);
      answer = restore();
      await new Promise((done) => setTimeout(done, 1_500));
      expect((await stored(sheet)).entries, 'the entry is back').toHaveLength(2);
      expect(await database.query(`select id from psa_timesheet where id = '${sheet}' for no key update skip locked`), 'the timesheet is held').toEqual([]);
    });
    expectOk(await answer, 'restore');
    expect((await stored(sheet)).sheet.map((one: any) => Number(one.total_hours))).toEqual([8]);
  });
});

test('an administrator of the organization does not approve their own either', async () => {
  const [boss] = await people(app, 1, 'psa_project_manager');
  const [member] = await app.database.query<{ id: string; organization_id: string }>(`select id, organization_id from sys_member where user_id = '${boss.id}'`);
  expectOk(await app.owner.call('POST', '/auth/organization/update-member-role', { memberId: member.id, organizationId: member.organization_id, role: 'admin' }), 'make them an administrator');
  const project = await staffedProject(app, manager, [boss], 'Of an organization administrator');
  const { psa_timesheet: sheet } = record(await book(boss, project.id, dated('2026-03-04')), 'book');
  expectOk(await submit(boss, sheet), 'submit');
  await app.database.query(`update sys_approval_request set status = 'recalled' where record_id = '${sheet}'`);
  const answer = await patchSheet(boss, sheet, { status: 'approved' });
  expect([answer.status, answer.code, answer.message]).toEqual([403, 'FORBIDDEN', expect.stringMatching(/^Nobody approves a timesheet of their own/)]);
  expect((await stored(sheet)).sheet).toMatchObject([{ status: 'submitted' }]);
});

test('nobody approves a timesheet of their own, nor one they created, also when no approval is waiting', async () => {
  const project = await staffedProject(app, manager, [...team, admin], 'Without an approval');
  const own = record(await book(admin, project.id, dated('2026-03-04')), 'book').psa_timesheet as string;
  const created = record(await admin.user.call('POST', '/data/psa_timesheet', { psa_project: project.id, owner_id: team[0].id, period_start: dated('2026-03-02'), period_end: dated('2026-03-08') }), 'create').id as string;
  expectOk(await post(admin, { psa_timesheet: created, psa_project: project.id, entry_date: dated('2026-03-04'), hours: 8 }), 'add');
  const [user] = await app.users(1, 'admin_full_access');
  for (const [person, sheet] of [[admin, own], [team[0], created]] as const) {
    expectOk(await submit(person, sheet), 'submit');
    await app.database.query(`update sys_approval_request set status = 'recalled' where record_id = '${sheet}'`);
    const before = await stored(sheet);
    const answer = await patchSheet(admin, sheet, { status: 'approved' });
    expect([answer.status, answer.code, answer.message]).toEqual([403, 'FORBIDDEN',
      'Nobody approves a timesheet of their own, or one they created for somebody else. Ask another administrator, or reject it so that it can be submitted again.']);
    expect(await stored(sheet)).toEqual(before);
    expectOk(await user.call('PATCH', `/data/psa_timesheet/${sheet}`, { status: 'approved' }), 'another administrator');
  }
});

test('a project that has timesheets cannot be deleted, and the answer says so', async () => {
  const project = await staffedProject(app, manager, team, 'Not deleted');
  const { psa_timesheet: sheet } = record(await book(team[0], project.id, dated('2026-03-04')), 'book');
  for (const status of ['draft', 'approved']) {
    if (status === 'approved') {
      expectOk(await submit(team[0], sheet), 'submit');
      expectOk(await decide(manager, sheet, 'approve'), 'approve');
    }
    const before = await stored(sheet);
    const answer = await admin.user.call('DELETE', `/data/psa_project/${project.id}`);
    expect([answer.status, answer.code], status).toEqual([409, 'DELETE_RESTRICTED']);
    expect(await stored(sheet), status).toEqual(before);
  }
});

describe('what was submitted stays as it was', () => {
  test('a submitted or approved timesheet keeps its person, project, period and hours, and goes back through its approval', async () => {
    const project = await staffedProject(app, manager, team, 'Kept as it was');
    const elsewhere = await staffedProject(app, manager, team, 'Not moved here');
    const entry = record(await book(team[0], project.id, dated('2026-03-04')), 'book');
    const gone = record(await book(team[0], project.id, dated('2026-03-05')), 'book');
    const bin = expectOk(await team[0].user.call('DELETE', `/data/psa_time_entry/${gone.id}`), 'delete').data.recycleBinEntryId;
    const sheet = entry.psa_timesheet;
    expectOk(await submit(team[0], sheet), 'submit');
    for (const end of ['submitted', 'approved']) {
      if (end === 'approved') expectOk(await decide(manager, sheet, 'approve'), 'approve');
      const before = await stored(sheet);
      for (const user of [team[0].user, app.owner]) {
        for (const values of [{ psa_project: elsewhere.id }, { period_end: dated('2026-03-07') }, { owner_id: admin.id }, { status: 'draft' }]) {
          expect((await user.call('PATCH', `/data/psa_timesheet/${sheet}`, values)).ok, `${end} ${user.email} ${Object.keys(values)}`).toBe(false);
        }
        const change = await user.call('PATCH', `/data/psa_time_entry/${entry.id}`, { hours: 9 });
        expect(change.ok).toBe(false);
        if (end === 'approved' && user !== app.owner) expect(change.message).toBe('This timesheet has been approved, so its hours stay as they are.');
        expect((await user.call('POST', `/data/psa_time_entry/recycle-bin/${bin}/restore`, {})).ok).toBe(false);
      }
      expect(await stored(sheet), end).toEqual(before);
    }
  });

  test('without an approval that waits, a submitted timesheet goes back through an administrator', async () => {
    const project = await staffedProject(app, manager, team, 'No approval waits');
    const { psa_timesheet: sheet } = record(await book(team[0], project.id, dated('2026-03-04')), 'book');
    expectOk(await submit(team[0], sheet), 'submit');
    await app.database.query(`update sys_approval_request set status = 'recalled' where record_id = '${sheet}'`);
    for (const person of [team[0], admin]) {
      const answer = await patchSheet(person, sheet, { status: 'draft' });
      expect([answer.status, answer.code, answer.message]).toEqual([409, 'RECORD_LOCKED',
        'This timesheet has been submitted. To correct it, recall it from its approval. If no approval is waiting, ask an administrator to reject it.']);
    }
    expectOk(await patchSheet(admin, sheet, { status: 'rejected' }), 'reject');
    expectOk(await patchSheet(team[0], sheet, { status: 'draft' }), 'open again');
  });

  /** Nobody waits for anybody in these, so all of them are on their way when the first is saved. */
  const weeksOf = async (name: string) => {
    const projects = [await staffedProject(app, manager, team, `${name} one`), await staffedProject(app, manager, team, `${name} two`)];
    return (await Promise.all(team.map(async (person) => {
      const weeks = [];
      for (const project of projects) {
        const entries = [];
        for (const day of [dated('2026-03-02'), dated('2026-03-03'), dated('2026-03-04')]) entries.push(record(await book(person, project.id, day, 1), 'book'));
        weeks.push({ person, project: project.id as string, sheet: entries[0].psa_timesheet as string, entries: entries.map((one) => one.id as string) });
      }
      return weeks;
    }))).flat();
  };
  type Week = Awaited<ReturnType<typeof weeksOf>>[number];
  const lines = ({ person, project, entries }: Week): (() => Promise<Answer>)[] => [
    () => book(person, project, dated('2026-03-05'), 2),
    () => patchEntry(person, entries[0], { hours: 3 }),
    () => patchEntry(person, entries[1], { entry_date: dated('2026-03-11') }),
    () => person.user.call('DELETE', `/data/psa_time_entry/${entries[2]}`),
    () => book(person, project, dated('2026-03-06'), 2),
  ];
  /** One request for each submission, for the hours that are on the timesheet, and every call is done or refused in the app's words. */
  const whatWasSubmittedStands = async (weeks: Week[], answers: Answer[], requests: string[], status: string) => {
    const refusals = answers.filter((answer) => !answer.ok && !['RECORD_LOCKED', 'CONCURRENT_UPDATE'].includes(answer.code!));
    expect(refusals.map((answer) => `${answer.status} ${answer.code} ${answer.message}`)).toEqual([]);
    for (const { sheet } of weeks) {
      const [now] = await app.database.query<{ status: string; total_hours: string; hours: string }>(
        `select status, total_hours, (select coalesce(sum(hours), 0) from psa_time_entry where psa_timesheet = t.id) as hours from psa_timesheet t where id = '${sheet}'`,
      );
      const asked = await requestsOf(sheet);
      expect([now.status, asked.map((one) => one.status)]).toEqual([status, requests]);
      expect(Number(now.total_hours)).toBe(Number(now.hours));
      if (status === 'submitted' || status === 'approved') {
        const payload = asked.at(-1)!.payload_json;
        expect(Number((typeof payload === 'string' ? JSON.parse(payload) : payload).total_hours)).toBe(Number(now.hours));
      }
    }
  };

  test('hours that are saved while the week is submitted are in it, or are refused', async () => {
    const weeks = await weeksOf('While submitting');
    const answers = await Promise.all(weeks.flatMap((week) => {
      const [add, change, move, remove, more] = lines(week);
      return [add(), change(), submit(week.person, week.sheet), move(), remove(), more()];
    }));
    await whatWasSubmittedStands(weeks, answers, ['pending'], 'submitted');
  });

  test.each([['recall', 'draft', 'recalled'], ['reject', 'rejected', 'rejected'], ['approve', 'approved', 'approved']] as const)(
    'hours that are saved in the moment of a %s change nothing that was decided, nor the week that is submitted after it', async (action, status, request) => {
      const weeks = await weeksOf(`While ${action}`);
      for (const { person, sheet } of weeks) expectOk(await submit(person, sheet), 'submit');
      const answers = await Promise.all(weeks.flatMap((week) => {
        const [first, ...rest] = lines(week);
        return [first(), decide(action === 'recall' ? week.person : manager, week.sheet, action), ...rest.map((go) => go())];
      }));
      await whatWasSubmittedStands(weeks, answers, [request], status);
      if (action === 'approve') return;
      if (action === 'reject') for (const { person, sheet } of weeks) expectOk(await patchSheet(person, sheet, { status: 'draft' }), 'open again');
      const again = await Promise.all(weeks.flatMap(({ person, project, sheet }) => [
        book(person, project, dated('2026-03-07'), 2), submit(person, sheet), book(person, project, dated('2026-03-08'), 2),
      ]));
      await whatWasSubmittedStands(weeks, again, [request, 'pending'], 'submitted');
    },
  );

  /** Holds the timesheets, so that the calls have begun one after the other, and wait when they are let go. */
  const queued = async (sheets: string[], calls: (() => Promise<Answer>)[]) => {
    const begun: Promise<Answer>[] = [];
    await app.database.atOnce(async (database) => {
      for (const sheet of [...sheets].sort()) await database.query(`select id from psa_timesheet where id = '${sheet}' for no key update`);
      for (const go of calls) {
        begun.push(go());
        await new Promise((done) => setTimeout(done, 1_000));
      }
    });
    return Promise.all(begun);
  };

  test('hours that come after the submission are refused, and those that came before are in it', async () => {
    const project = await staffedProject(app, manager, team, 'One after the other');
    const after = record(await book(team[0], project.id, dated('2026-03-04'), 1), 'book');
    const [submitted, late] = await queued([after.psa_timesheet], [() => submit(team[0], after.psa_timesheet), () => book(team[0], project.id, dated('2026-03-05'), 2)]);
    expect([submitted.status, late.status, late.code]).toEqual([200, 409, 'RECORD_LOCKED']);
    expect(late.message).toBe('This timesheet has been submitted, so its hours cannot change. To correct them, recall it from its approval.');
    const before = record(await book(team[1], project.id, dated('2026-03-04'), 1), 'book');
    const answers = await queued([before.psa_timesheet], [() => book(team[1], project.id, dated('2026-03-05'), 2), () => submit(team[1], before.psa_timesheet)]);
    expect(answers.map((answer) => answer.ok)).toEqual([true, true]);
    for (const [sheet, hours] of [[after.psa_timesheet, 1], [before.psa_timesheet, 3]] as const) {
      const requests = await requestsOf(sheet);
      expect(requests.map((one) => one.status)).toEqual(['pending']);
      const payload = requests[0].payload_json;
      expect(Number((typeof payload === 'string' ? JSON.parse(payload) : payload).total_hours)).toBe(hours);
      expect(Number((await app.database.query<{ total_hours: string }>(`select total_hours from psa_timesheet where id = '${sheet}'`))[0].total_hours)).toBe(hours);
    }
  });

  test.each([['submits it twice', { status: 'submitted' }], ['changes its notes', { notes: 'Two windows' }], ['takes it back', { status: 'draft' }]] as const)(
    'a week is submitted once, also when its person %s in the same moment', async (title, values) => {
      const project = await staffedProject(app, manager, team, `Once, ${title}`);
      const { psa_timesheet: sheet } = record(await book(team[0], project.id, dated('2026-03-04')), 'book');
      const [first, second] = await queued([sheet], [() => submit(team[0], sheet), () => patchSheet(team[0], sheet, values)]);
      expect([first.status, second.status, second.code]).toEqual([200, 409, 'CONCURRENT_UPDATE']);
      expect((await requestsOf(sheet)).map((one) => one.status)).toEqual(['pending']);
      expect((await app.database.query(`select status from psa_timesheet where id = '${sheet}'`))).toEqual([{ status: 'submitted' }]);
    },
  );

  test('hours that wait for a timesheet which is deleted are refused, and nothing of them stays', async () => {
    const project = await staffedProject(app, manager, team, 'Deleted meanwhile');
    const { psa_timesheet: sheet } = record(await book(team[0], project.id, dated('2026-03-04')), 'book');
    const answers = await queued([sheet], [
      () => team[0].user.call('DELETE', `/data/psa_timesheet/${sheet}`),
      () => book(team[0], project.id, dated('2026-03-05'), 2),
      () => post(team[0], { psa_timesheet: sheet, psa_project: project.id, entry_date: dated('2026-03-06'), hours: 1 }),
    ]);
    expect(answers.map((answer) => [answer.status, answer.code])).toEqual([[200, undefined], [409, 'CONCURRENT_UPDATE'], [409, 'CONCURRENT_UPDATE']]);
    expect(answers[1].message).toBe('The timesheet for these hours has just been changed somewhere else, so they were not saved. Save them again.');
    expect(await app.database.query(`select id from psa_time_entry where psa_project = '${project.id}'`)).toEqual([]);
    expectOk(await book(team[0], project.id, dated('2026-03-05'), 2), 'save them again');
  });

  test('a timesheet that waited while its project or person changed is not submitted or deleted as it was', async () => {
    const from = await staffedProject(app, manager, team, 'Moved from');
    const to = await staffedProject(app, next, team, 'Moved to');
    for (const values of [{ psa_project: to.id }]) {
      for (const then of ['submit', 'delete'] as const) {
        const { psa_timesheet: sheet } = record(await book(team[0], from.id, dated('2026-03-04')), 'book');
        const last = () => (then === 'submit' ? submit(team[0], sheet) : team[0].user.call('DELETE', `/data/psa_timesheet/${sheet}`));
        const answers = await queued([sheet], [() => patchSheet(team[0], sheet, values), last]);
        expect(answers.map((answer) => [answer.status, answer.code]), `${Object.keys(values)} ${then}`).toEqual([[200, undefined], [409, 'CONCURRENT_UPDATE']]);
        expect((await stored(sheet)).sheet).toMatchObject([{ status: 'draft', ...values }]);
        expect(await requestsOf(sheet)).toEqual([]);
        expectOk(await team[0].user.call('DELETE', `/data/psa_timesheet/${sheet}`), 'delete');
      }
    }
    const given = record(await admin.user.call('POST', '/data/psa_timesheet', { psa_project: from.id, owner_id: team[0].id, period_start: dated('2026-03-02'), period_end: dated('2026-03-08') }), 'create').id;
    const answers = await queued([given], [() => patchSheet(admin, given, { owner_id: team[1].id }), () => submit(team[0], given)]);
    expect([answers[0].status, answers[1].status, answers[1].code]).toEqual([200, 409, 'CONCURRENT_UPDATE']);
    expect((await stored(given)).sheet).toMatchObject([{ status: 'draft', owner_id: team[1].id }]);
  });

  test('of two moves of one entry in the same moment, the second is asked to load it again', async () => {
    const project = await staffedProject(app, manager, team, 'Moved twice');
    const entry = record(await book(team[0], project.id, dated('2026-03-04'), 1), 'book');
    for (const day of [dated('2026-03-11'), dated('2026-03-18')]) expectOk(await book(team[0], project.id, day, 1), 'book');
    const answers = await queued([entry.psa_timesheet], [
      () => patchEntry(team[0], entry.id, { entry_date: dated('2026-03-12') }), () => patchEntry(team[0], entry.id, { entry_date: dated('2026-03-19') }),
    ]);
    expect(answers.map((answer) => [answer.status, answer.code])).toEqual([[200, undefined], [409, 'CONCURRENT_UPDATE']]);
  });
});

describe('nobody waits for somebody who waits for them', () => {
  /** What `go` waits for while `held` is held, it takes before any of `free`. */
  const takes = async (held: [string, string], free: [string, string][], go: () => Promise<Answer>) => {
    let answer!: Promise<Answer>;
    const others: unknown[] = [];
    await app.database.atOnce(async (database) => {
      await database.query(`select id from ${held[0]} where id = '${held[1]}' for no key update`);
      answer = go();
      await new Promise((done) => setTimeout(done, 1_500));
      const [{ waiting }] = await database.query<{ waiting: number }>(`select count(*)::int as waiting from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`);
      expect(waiting, 'it waits').toBeGreaterThan(0);
      for (const [table, id] of free) others.push((await database.query(`select id from ${table} where id = '${id}' for no key update skip locked`)).length);
    });
    expect(others, `${free.map(([table]) => table)} are free`).toEqual(free.map(() => 1));
    expectOk(await answer, 'when it has its turn');
  };

  test('everybody takes the staffing first, then timesheets, then projects, the smaller id first', async () => {
    const projects = [await staffedProject(app, manager, team, 'Order one'), await staffedProject(app, manager, team, 'Order two')].map((one) => one.id as string).sort();
    const [person] = team;
    const entries: Record<string, any>[] = [];
    for (const project of projects) for (const day of [dated('2026-03-04'), dated('2026-03-11')]) entries.push(record(await book(person, project, day, 1), 'book'));
    const sheets = entries.map((one) => one.psa_timesheet as string).sort();
    const on = (sheet: string) => entries.find((one) => one.psa_timesheet === sheet)!;
    const project = (id: string): [string, string] => ['psa_project', id];
    const sheet = (id: string): [string, string] => ['psa_timesheet', id];
    // Hours that stay, so that no timesheet goes while the others move. What an import brings goes again, since a job takes one entry a day.
    for (const project of projects) for (const day of [dated('2026-03-02'), dated('2026-03-09')]) expectOk(await book(person, project, day, 1), 'book');
    const next = (day: unknown) => new Date(Date.parse(String(day).slice(0, 10)) + 86_400_000).toISOString().slice(0, 10);
    const line = (one: Record<string, unknown>) => ({ psa_project: one.psa_project, entry_date: next(one.entry_date), hours: 1, notes: 'imported' });
    const bring = (rows: object[]) => async () => {
      await app.database.query(`delete from psa_time_entry where notes = 'imported' and owner_id = '${person.id}'`);
      const answer = await person.user.call('POST', '/data/psa_time_entry/import', { format: 'json', rows });
      expect(answer.data).toMatchObject({ ok: rows.length, errors: 0 });
      return answer;
    };

    // An import that names them in either order.
    for (const rows of [sheets, [...sheets].reverse()].map((ids) => ids.map((id) => line(on(id))))) {
      await takes(sheet(sheets[0]), [...sheets.slice(1).map(sheet), ...projects.map(project)], bring(rows));
    }
    let weeks = 0; // and one week without a timesheet
    for (const rows of [entries, [...entries].reverse()].map((each) => each.map(line))) {
      await takes(project(projects[0]), [project(projects[1])], bring(rows));
      await takes(project(projects[0]), [project(projects[1])], bring(rows.map((each, at) => (at === 1 ? { ...each, entry_date: dated(`2026-05-${10 + 7 * weeks++}`) } : each))));
    }
    // One of its projects alone is not held while it is at work.
    const one = entries.filter((each) => each.psa_project === projects[0]);
    await takes(sheet(one.map((each) => each.psa_timesheet as string).sort()[1]), [project(projects[0])], bring(one.map(line)));

    // An entry that moves, there and back, and then to a week without a timesheet.
    const [low, high] = [entries[0], entries[2]].map((each) => each.psa_timesheet as string).sort();
    const moving = on(high).id;
    expectOk(await patchEntry(person, moving, { entry_date: dated('2026-03-06') }), 'a day that is free on both');
    for (const [target, at] of [[low, on(low)], [high, on(high)]] as const) {
      await takes(sheet(low), [sheet(high), ...projects.map(project)], () => patchEntry(person, moving, { psa_timesheet: target, psa_project: at.psa_project }));
    }
    expectOk(await patchEntry(person, moving, { entry_date: dated('2026-03-04') }), 'its own day');
    for (const [from, to] of [[entries[0], projects[1]], [entries[2], projects[0]]] as const) {
      const [row] = await app.database.query<{ id: string }>(`select id from psa_project_member where psa_project = '${to}' and person = '${person.id}'`);
      await takes(['psa_project_member', row.id], [sheet(from.psa_timesheet), ...projects.map(project)], () => patchEntry(person, from.id, { psa_project: to, entry_date: dated('2026-03-25') }));
      const back = () => patchEntry(person, from.id, { psa_project: from.psa_project, entry_date: from.entry_date });
      expectOk(await back(), 'back');
      await app.database.query(`delete from psa_timesheet where psa_project = '${to}' and period_start = '${dated('2026-03-23')}'`);
      await takes(project(projects[0]), [project(projects[1])], () => patchEntry(person, from.id, { psa_project: to, entry_date: dated('2026-03-25') }));
      expectOk(await back(), 'back');
    }

    // A submission, its recall, and a timesheet that moves.
    const week = entries[0].psa_timesheet as string;
    const there = project(entries[0].psa_project as string);
    await takes(sheet(week), [there], () => submit(person, week));
    await takes(sheet(week), [there], () => decide(person, week, 'recall'));
    const { id: empty } = record(await person.user.call('POST', '/data/psa_timesheet', { psa_project: projects[0], period_start: dated('2026-04-06'), period_end: dated('2026-04-12') }), 'create');
    await takes(project(projects[0]), [project(projects[1])], () => patchSheet(person, empty, { psa_project: projects[1] }));
    await takes(project(projects[0]), [project(projects[1])], () => patchSheet(person, empty, { psa_project: projects[0] }));
  });

  test('a move and an import that wait while somebody starts their week take that timesheet before the projects', async () => {
    const projects = [await staffedProject(app, manager, team, 'Started one'), await staffedProject(app, manager, team, 'Started two')].map((one) => one.id as string).sort();
    const starting = [
      async (person: Person, day: string) => {
        const entry = record(await book(person, projects[1], dated('2026-03-04'), 1), 'book');
        return () => patchEntry(person, entry.id, { psa_project: projects[0], entry_date: day });
      },
      async (person: Person, day: string) => () => person.user.call('POST', '/data/psa_time_entry/import', {
        format: 'json', rows: projects.map((project) => ({ psa_project: project, entry_date: project === projects[0] ? day : dated('2026-03-05'), hours: 1 })),
      }),
    ];
    for (const [at, prepare] of starting.entries()) {
      const person = team[at];
      expectOk(await book(person, projects[1], dated('2026-03-05'), 1), 'book');
      const go = await prepare(person, dated('2026-04-08'));
      const [staffing] = await app.database.query<{ id: string }>(`select id from psa_project_member where psa_project = '${projects[0]}' and person = '${person.id}'`);
      const sheet = `started${at}`;
      let answer!: Promise<Answer>;
      await app.database.atOnce(async (starter) => {
        await app.database.atOnce(async (database) => {
          await database.query(`select id from psa_project_member where id = '${staffing.id}' for no key update`);
          answer = go();
          await new Promise((done) => setTimeout(done, 1_500));
          // The week begins while the call waits for the staffing, and somebody is at work on it.
          await app.database.query(`insert into psa_timesheet (id, name, owner_id, entered_by, psa_project, period_start, period_end, status, organization_id)
            select '${sheet}', 'Started meanwhile', '${person.id}', '${person.id}', id, '${dated('2026-04-06')}', '${dated('2026-04-12')}', 'draft', organization_id from psa_project where id = '${projects[0]}'`);
          expect(await starter.query(`select id from psa_timesheet where id = '${sheet}' for no key update`)).toHaveLength(1);
        });
        await new Promise((done) => setTimeout(done, 1_500));
        const [{ waiting }] = await starter.query<{ waiting: number }>(`select count(*)::int as waiting from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`);
        expect(waiting, 'it waits').toBeGreaterThan(0);
        for (const project of projects) expect(await starter.query(`select id from psa_project where id = '${project}' for no key update skip locked`), 'the projects are free').toHaveLength(1);
      });
      expectOk(await answer, 'when it has its turn');
      expect((await stored(sheet)).entries).toHaveLength(1);
    }
  });

  test('hours that are moved crosswise, and imports in opposite order, are all saved', async () => {
    const projects = [await staffedProject(app, manager, team, 'Crosswise one'), await staffedProject(app, manager, team, 'Crosswise two')].map((one) => one.id as string);
    // Each has hours on both that stay, so that no timesheet goes meanwhile. The two that change places are on days of their own, since a job takes one entry a day.
    for (const person of team) for (const project of projects) expectOk(await book(person, project, dated('2026-03-02'), 1), 'book');
    const DAYS = [[dated('2026-03-04'), dated('2026-03-05')], [dated('2026-03-25'), dated('2026-03-26')]];
    const weeks = await Promise.all(team.map((person) => Promise.all(projects.map(async (project, which) => record(await book(person, project, DAYS[0][which], 1), 'book')))));
    for (const days of DAYS) {
      const answers = await Promise.all(team.flatMap((person, at) => weeks[at].map((entry, which) => patchEntry(person, entry.id, { psa_project: projects[1 - which], entry_date: days[which] }))));
      expect(answers.filter((answer) => !answer.ok).map((answer) => `${answer.status} ${answer.code}`), days[0]).toEqual([]);
      projects.reverse();
    }
    const rowsOn = (...days: string[]) => projects.flatMap((project) => days.map((day) => ({ psa_project: project, entry_date: day, hours: 1 })));
    const two = [rowsOn(dated('2026-03-03'), dated('2026-03-05'), dated('2026-03-12')), rowsOn(dated('2026-03-06'), dated('2026-03-07'), dated('2026-03-13')).reverse()];
    const imports = await Promise.all(team.flatMap((person) => two.map((each) => person.user.call('POST', '/data/psa_time_entry/import', { format: 'json', rows: each }))));
    for (const answer of imports) expect(expectOk(answer, 'import').data).toMatchObject({ ok: 6, errors: 0 });
  });
});
