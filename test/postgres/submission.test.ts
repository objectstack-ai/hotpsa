import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';

let app: RunningApp;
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
  entries: await app.database.query(`select id, psa_project, entry_date::text, hours, notes, is_billable from psa_time_entry where psa_timesheet = '${sheet}' order by id`),
});

/** Every way to add, change, move or take away hours that stand on `sheet`, or to change it. `own` is an entry of whoever tries. */
const ways = (who: Person, sheet: string, project: string, elsewhere: string, entry: string, own?: { id: string; psa_timesheet: string }): Record<string, () => Promise<Answer>> => {
  const line = { psa_timesheet: sheet, psa_project: project, entry_date: '2026-03-05', hours: 9 };
  return {
    'add an entry': () => post(who, line),
    'import an entry': () => who.user.call('POST', '/data/psa_time_entry/import', { format: 'json', rows: [line] }),
    'clone an entry': () => who.user.call('POST', `/data/psa_time_entry/${entry}/clone`, {}),
    'change the hours': () => patchEntry(who, entry, { hours: 12 }),
    'change what is billable': () => patchEntry(who, entry, { is_billable: false }),
    'move an entry to another week': () => patchEntry(who, entry, { entry_date: '2026-03-12' }),
    'move an entry to another project': () => patchEntry(who, entry, { psa_project: elsewhere }),
    'delete an entry': () => who.user.call('DELETE', `/data/psa_time_entry/${entry}`),
    ...(own && {
      'move an entry of their own onto it': () => patchEntry(who, own.id, { psa_timesheet: sheet }),
      'move an entry onto a timesheet of their own': () => patchEntry(who, entry, { psa_timesheet: own.psa_timesheet }),
      'clone an entry of their own onto it': () => who.user.call('POST', `/data/psa_time_entry/${own.id}/clone`, { overrides: { psa_timesheet: sheet } }),
    }),
    'write its notes': () => patchSheet(who, sheet, { notes: 'changed' }),
    'move it to another project': () => patchSheet(who, sheet, { psa_project: elsewhere }),
    'change its period': () => patchSheet(who, sheet, { period_end: '2026-03-07' }),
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
      else expect(way === 'set it to Approved' ? [400, 403, 404, 409] : [403, 404, 409], `${name}: ${way} ${answer.status}`).toContain(answer.status);
      expect(await stored(sheet), `${name}: ${way}`).toEqual(before);
    }
  }
};

describe('only the person changes their hours and their timesheet; the approver reads and decides', () => {
  test.each([['a project manager', () => manager], ['a delivery lead', () => lead]] as const)('with %s as the approver', async (title, whom) => {
    const boss = whom();
    const project = await staffedProject(app, boss, team, `Of ${title}`);
    const elsewhere = await staffedProject(app, boss, team, `Another of ${title}`);
    const entry = record(await book(team[0], project.id, '2026-03-04'), 'book');
    const sheet = entry.psa_timesheet;
    const [bossOwn, mateOwn] = [boss, team[1]].map((person) => book(person, project.id, '2026-03-04'));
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
      expectOk(await book(team[0], project.id, '2026-03-05', 2), 'add');
      expectOk(await patchSheet(team[0], sheet, { status: 'draft' }), 'open again');
    }
  });

  test('who managed the project before changes nothing either', async () => {
    const project = await staffedProject(app, manager, team, 'Handed over');
    const elsewhere = await staffedProject(app, manager, team, 'Kept');
    const entry = record(await book(team[0], project.id, '2026-03-04'), 'book');
    const own = record(await book(manager, project.id, '2026-03-04'), 'book');
    expectOk(await submit(team[0], entry.psa_timesheet), 'submit');
    expectOk(await decide(manager, entry.psa_timesheet, 'reject'), 'reject');
    expectOk(await lead.user.call('PATCH', `/data/psa_project/${project.id}`, { project_manager: next.id }), 'hand over');
    await nobodyChanges([['former manager', manager, own], ['new manager', next]], entry.psa_timesheet, project.id, elsewhere.id, entry.id);
  });

  test('also when the person has shared the timesheet with them', async () => {
    const project = await staffedProject(app, manager, team, 'Shared');
    const elsewhere = await staffedProject(app, manager, team, 'Shared elsewhere');
    const entry = record(await book(team[0], project.id, '2026-03-04'), 'book');
    const own = [];
    for (const person of [manager, team[1]]) {
      own.push(record(await book(person, project.id, '2026-03-04'), 'book'));
      const share = { recipientType: 'user', recipientId: person.id, accessLevel: 'edit' };
      expectOk(await team[0].user.call('POST', `/data/psa_timesheet/${entry.psa_timesheet}/shares`, share), 'share');
    }
    const answer = await patchEntry(manager, entry.id, { hours: 12 });
    expect([answer.status, answer.code, answer.message]).toEqual([403, 'FORBIDDEN', 'Hours are entered and changed only by the person who worked them.']);
    await nobodyChanges([['approver', manager, own[0]], ['teammate', team[1], own[1]]], entry.psa_timesheet, project.id, elsewhere.id, entry.id);
  });
});

describe('an administrator enters hours for somebody else on a timesheet that they created for them', () => {
  const week = { period_start: '2026-03-02', period_end: '2026-03-08' };

  test('not on one that the person created, and the answer says what to do', async () => {
    const project = await staffedProject(app, admin, team, 'Created by the person');
    const entry = record(await book(team[0], project.id, '2026-03-04'), 'book');
    const own = record(await book(admin, project.id, '2026-03-04'), 'book');
    const elsewhere = await staffedProject(app, admin, team, 'Created by the person, elsewhere');
    const who: Parameters<typeof nobodyChanges>[0] = [['administrator', admin, own]];
    await nobodyChanges(who, entry.psa_timesheet, project.id, elsewhere.id, entry.id);

    const line = await post(admin, { psa_timesheet: entry.psa_timesheet, psa_project: project.id, entry_date: '2026-03-05', hours: 1 });
    expect([line.status, line.code, line.message]).toEqual([403, 'FORBIDDEN',
      'Only the person and whoever created a timesheet enter and change its hours. Ask them, or create a timesheet for the person and add the hours there. Somebody else then approves it.']);
    const move = await patchSheet(admin, entry.psa_timesheet, { psa_project: elsewhere.id });
    expect([move.status, move.code, move.message]).toEqual([403, 'FORBIDDEN',
      'Only the person and whoever created a timesheet delete it, or change its person, project or period. Ask them, or create another timesheet for the person.']);
    const second = await admin.user.call('POST', '/data/psa_timesheet', { psa_project: project.id, owner_id: team[0].id, ...week });
    expect([second.status, second.code]).toEqual([409, 'DUPLICATE_VALUE']);
    expect(second.message).toMatch(/^The person already has a timesheet for this project and period: .+ Ask them to add the hours\.$/);

    expectOk(await submit(team[0], entry.psa_timesheet), 'submit');
    await nobodyChanges(who, entry.psa_timesheet, project.id, elsewhere.id, entry.id); // while it waits
    expectOk(await decide(admin, entry.psa_timesheet, 'reject'), 'reject');
    await nobodyChanges(who, entry.psa_timesheet, project.id, elsewhere.id, entry.id);
  });

  test('on one they created they add, import, change and delete, no other administrator does, and somebody else approves', async () => {
    const project = await staffedProject(app, admin, team, 'Created for them');
    const elsewhere = await staffedProject(app, admin, team, 'Created for them, elsewhere');
    const { id: sheet } = record(await admin.user.call('POST', '/data/psa_timesheet', { psa_project: project.id, owner_id: team[0].id, ...week }), 'create');
    const line = (day: string, hours: number) => ({ psa_timesheet: sheet, psa_project: project.id, entry_date: day, hours });
    const entry = record(await post(admin, line('2026-03-02', 8)), 'add');
    const imported = await admin.user.call('POST', '/data/psa_time_entry/import', { format: 'json', rows: [line('2026-03-03', 7), line('2026-03-04', 6)] });
    expect(expectOk(imported, 'import').data).toMatchObject({ ok: 2, errors: 0 });
    expectOk(await patchEntry(admin, entry.id, { hours: 5 }), 'change');
    const wrong = record(await post(admin, line('2026-03-05', 1)), 'add');
    expectOk(await admin.user.call('DELETE', `/data/psa_time_entry/${wrong.id}`), 'delete');
    expect(record(await book(team[0], project.id, '2026-03-06', 2), 'the person adds theirs').psa_timesheet).toBe(sheet);

    const [user] = await app.users(1);
    const [member] = await app.database.query<{ id: string; organization_id: string; user_id: string }>(
      `select m.id, m.organization_id, m.user_id from sys_member m join sys_user u on u.id = m.user_id where u.email = '${user.email}'`,
    );
    const promotion = { memberId: member.id, organizationId: member.organization_id, role: 'admin' };
    expectOk(await app.owner.call('POST', '/auth/organization/update-member-role', promotion), 'make them an administrator');
    await nobodyChanges([['other administrator', { user, id: member.user_id }]], sheet, project.id, elsewhere.id, entry.id);

    expectOk(await submit(team[0], sheet), 'submit');
    expect((await decide(admin, sheet, 'approve')).status).toBe(403);
    expectOk(await decide(lead, sheet, 'approve'), 'approve');
    expect((await stored(sheet)).sheet).toMatchObject([{ status: 'approved' }]);
    expect(Number((await app.database.query<{ total_hours: string }>(`select total_hours from psa_timesheet where id = '${sheet}'`))[0].total_hours)).toBe(20);
  });
});

describe('what was submitted stays as it was', () => {
  test('a submitted or approved timesheet keeps its person, project, period and hours, and goes back through its approval', async () => {
    const project = await staffedProject(app, manager, team, 'Kept as it was');
    const elsewhere = await staffedProject(app, manager, team, 'Not moved here');
    const entry = record(await book(team[0], project.id, '2026-03-04'), 'book');
    const gone = record(await book(team[0], project.id, '2026-03-05'), 'book');
    const bin = expectOk(await team[0].user.call('DELETE', `/data/psa_time_entry/${gone.id}`), 'delete').data.recycleBinEntryId;
    const sheet = entry.psa_timesheet;
    expectOk(await submit(team[0], sheet), 'submit');
    for (const end of ['submitted', 'approved']) {
      if (end === 'approved') expectOk(await decide(manager, sheet, 'approve'), 'approve');
      const before = await stored(sheet);
      for (const user of [team[0].user, app.owner]) {
        for (const values of [{ psa_project: elsewhere.id }, { period_end: '2026-03-07' }, { owner_id: admin.id }, { status: 'draft' }]) {
          expect((await user.call('PATCH', `/data/psa_timesheet/${sheet}`, values)).ok, `${end} ${user.email} ${Object.keys(values)}`).toBe(false);
        }
        expect((await user.call('PATCH', `/data/psa_time_entry/${entry.id}`, { hours: 9 })).ok).toBe(false);
        expect((await user.call('POST', `/data/psa_time_entry/recycle-bin/${bin}/restore`, {})).ok).toBe(false);
      }
      expect(await stored(sheet), end).toEqual(before);
    }
  });

  /** Nobody waits for anybody in these, so all of them are on their way when the first is saved. */
  const weeksOf = async (name: string) => {
    const projects = [await staffedProject(app, manager, team, `${name} one`), await staffedProject(app, manager, team, `${name} two`)];
    return (await Promise.all(team.map(async (person) => {
      const weeks = [];
      for (const project of projects) {
        const entries = [];
        for (const day of ['2026-03-02', '2026-03-03', '2026-03-04']) entries.push(record(await book(person, project.id, day, 1), 'book'));
        weeks.push({ person, project: project.id as string, sheet: entries[0].psa_timesheet as string, entries: entries.map((one) => one.id as string) });
      }
      return weeks;
    }))).flat();
  };
  type Week = Awaited<ReturnType<typeof weeksOf>>[number];
  const lines = ({ person, project, entries }: Week): (() => Promise<Answer>)[] => [
    () => book(person, project, '2026-03-05', 2),
    () => patchEntry(person, entries[0], { hours: 3 }),
    () => patchEntry(person, entries[1], { entry_date: '2026-03-11' }),
    () => person.user.call('DELETE', `/data/psa_time_entry/${entries[2]}`),
    () => book(person, project, '2026-03-06', 2),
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
        book(person, project, '2026-03-07', 2), submit(person, sheet), book(person, project, '2026-03-08', 2),
      ]));
      await whatWasSubmittedStands(weeks, again, [request, 'pending'], 'submitted');
    },
  );

  /** Holds the project, so that the calls have begun one after the other, and wait when it is let go. */
  const queued = async (project: string, calls: (() => Promise<Answer>)[]) => {
    const begun: Promise<Answer>[] = [];
    await app.database.atOnce(async (database) => {
      await database.query(`select id from psa_project where id = '${project}' for no key update`);
      for (const go of calls) {
        begun.push(go());
        await new Promise((done) => setTimeout(done, 1_000));
      }
    });
    return Promise.all(begun);
  };

  test('hours that come after the submission are refused, and those that came before are in it', async () => {
    const project = await staffedProject(app, manager, team, 'One after the other');
    const after = record(await book(team[0], project.id, '2026-03-04', 1), 'book');
    const [submitted, late] = await queued(project.id, [() => submit(team[0], after.psa_timesheet), () => book(team[0], project.id, '2026-03-05', 2)]);
    expect([submitted.status, late.status, late.code]).toEqual([200, 409, 'RECORD_LOCKED']);
    const before = record(await book(team[1], project.id, '2026-03-04', 1), 'book');
    const answers = await queued(project.id, [() => book(team[1], project.id, '2026-03-05', 2), () => submit(team[1], before.psa_timesheet)]);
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
      const { psa_timesheet: sheet } = record(await book(team[0], project.id, '2026-03-04'), 'book');
      const [first, second] = await queued(project.id, [() => submit(team[0], sheet), () => patchSheet(team[0], sheet, values)]);
      expect([first.status, second.status, second.code]).toEqual([200, 409, 'CONCURRENT_UPDATE']);
      expect((await requestsOf(sheet)).map((one) => one.status)).toEqual(['pending']);
      expect((await app.database.query(`select status from psa_timesheet where id = '${sheet}'`))).toEqual([{ status: 'submitted' }]);
    },
  );
});
