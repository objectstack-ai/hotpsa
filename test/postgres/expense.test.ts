// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp, type User } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';

/** Expenses of a project and their approval: rules 7, 8, 9 and 12 of docs/phases/02/design.md. */
let app: RunningApp;
let manager: Person;
let next: Person; // manages a project after `manager`
let lead: Person;
let finance: Person;
let team: Person[];
let admin: Person; // the one who registered first
let other: Person; // a second administrator
let settings: string;
/** Two projects that the tests share, and what a project of its own is made for. */
let harbor: string; // managed by `manager`
let quay: string; // managed by `next`
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  [manager, next] = await people(app, 2, 'psa_project_manager');
  [lead] = await people(app, 1, 'psa_delivery_lead');
  [finance] = await people(app, 1, 'psa_finance');
  team = await people(app, 4, 'psa_team_member');
  const [second] = await app.users(1, 'admin_full_access');
  [admin, other] = await Promise.all([app.owner, second].map(async (user) => ({ user, id: await one(`select id as v from sys_user where email = '${user.email}'`) })));
  // An approval that finds nobody else asks the administrators of the organization.
  const [member] = await app.database.query<{ id: string; organization_id: string }>(`select id, organization_id from sys_member where user_id = '${other.id}'`);
  expectOk(await app.owner.call('POST', '/auth/organization/update-member-role', { memberId: member.id, organizationId: member.organization_id, role: 'admin' }), 'make them an administrator');
  settings = await one('select id as v from psa_settings');
  harbor = (await staffedProject(app, manager, [...team, next], 'Harbor')).id;
  quay = (await staffedProject(app, next, team, 'Quay')).id;
});
afterAll(() => app?.stop());

const one = async (sql: string) => (await app.database.query<{ v: string }>(sql))[0].v;
const PATH = '/data/psa_expense';
const DAY = '2026-03-04';
const paid = (project: string, more: Record<string, unknown> = {}) => ({ name: 'Train', psa_project: project, expense_date: DAY, amount: 84.5, ...more });
const enter = async (person: Person, project: string, more = {}) => (await person.user.create('psa_expense', paid(project, more))).id;
const change = (who: User, id: string, values: Record<string, unknown>) => who.call('PATCH', `${PATH}/${id}`, values);
const submit = (person: Person, id: string) => change(person.user, id, { status: 'submitted' });
interface Row { name: string; project: string; day: string; amount: number; rebilled: boolean; status: string; owner: string; approver: string | null; reason: string | null }
const row = async (id: string): Promise<Row | undefined> =>
  (await app.database.query<Row>(
    `select name, psa_project as project, left(expense_date::text, 10) as day, amount, is_rebilled as rebilled, status, owner_id as owner, approver, sent_back_reason as reason from psa_expense where id = '${id}'`,
  )).map((found) => ({ ...found, amount: Number(found.amount) }))[0];
/** Who is asked about an expense, for each of its requests. */
const asked = async (id: string) =>
  (await app.database.query<{ id: string; status: string; people: string | null }>(
    `select id, status, pending_approvers as people from sys_approval_request where record_id = '${id}' order by created_at`,
  )).map((found) => ({ ...found, people: (found.people ?? '').split(',').filter(Boolean).sort() }));
const pendingOf = async (id: string) => (await asked(id)).find((request) => request.status === 'pending')!;
const decide = async (who: User, id: string, decision: 'approve' | 'reject' | 'recall') =>
  who.call('POST', `/approvals/requests/${(await pendingOf(id)).id}/${decision}`, { comment: 'test' });
const approved = async (person: Person, project: string, by: Person, more = {}) => {
  const id = await enter(person, project, { ...more, status: 'submitted' });
  expectOk(await decide(by.user, id, 'approve'), 'approve');
  expect((await row(id))!.status).toBe('approved');
  return id;
};
const sendBack = (who: User, id: string, reason: unknown = 'Wrong amount') => who.action('psa_expense', 'send_back_expense', { reason }, id);
const said = ({ status, code, message }: Answer) => [status, code, message];
const reads = async (who: User, id: string) => (await who.call('GET', `${PATH}/${id}`)).status;
const listed = async (who: User, ids: string[]) =>
  (expectOk(await who.call('POST', `${PATH}/query`, { where: { id: { $in: ids } } }), 'list').data.records as { id: string }[]).map(({ id }) => id).sort();

const closedThrough = async () => (await one('select left(closed_through::text, 10) as v from psa_settings')) ?? '';
const shift = (day: string, by: number) => new Date(Date.parse(day) + by * 86_400_000).toISOString().slice(0, 10);
const closeThrough = async (day: string) => {
  const stands = await closedThrough();
  if (stands > day) expectOk(await finance.user.action('psa_settings', 'open_time_again', { from: shift(day, 1), through: stands }, settings), 'open again');
  else if (stands !== day) expectOk(await finance.user.action('psa_settings', 'close_time', { day, waiting: 0 }, settings), 'close');
  expect(await closedThrough()).toBe(day);
};
const openAll = () => closeThrough('2020-12-31');

/** `next` takes a project over from `manager`, who leaves it. */
const handOver = async (project: string) => {
  expectOk(await lead.user.call('PATCH', `/data/psa_project/${project}`, { project_manager: next.id }), 'another manager');
  expect(await one(`select project_manager as v from psa_project where id = '${project}'`)).toBe(next.id);
};

describe('from the person to the approval', () => {
  test('an expense is entered, submitted and approved by who manages the project, to the cent', async () => {
    const id = await enter(team[0], harbor, { amount: 40.155, is_rebilled: true });
    expect(await row(id)).toEqual({ name: 'Train', project: harbor, day: DAY, amount: 40.16, rebilled: true, status: 'draft', owner: team[0].id, approver: null, reason: null });
    expect(await asked(id)).toEqual([]);
    expectOk(await change(team[0].user, id, { amount: 1.005 }), 'change the draft');
    expect((await row(id))!.amount).toBe(1.01);
    expectOk(await submit(team[0], id), 'submit');
    expect(await row(id)).toMatchObject({ status: 'submitted', approver: manager.id });
    expect((await asked(id)).map(({ status, people }) => [status, people])).toEqual([['pending', [manager.id]]]);
    const { data } = expectOk(await manager.user.call('GET', `/approvals/requests/${(await pendingOf(id)).id}`), 'the request');
    expect(Number(data.payload.amount)).toBe(1.01);
    expectOk(await decide(manager.user, id, 'approve'), 'approve');
    expect(await row(id)).toMatchObject({ status: 'approved', approver: manager.id });
  });

  test('a rejected one is corrected and submitted again at once', async () => {
    const id = await enter(team[0], harbor, { status: 'submitted' });
    expectOk(await decide(manager.user, id, 'reject'), 'reject');
    expect((await row(id))!.status).toBe('rejected');
    expectOk(await change(team[0].user, id, { amount: 50, status: 'submitted' }), 'correct and submit');
    expect(await row(id)).toMatchObject({ amount: 50, status: 'submitted', approver: manager.id });
    expect((await asked(id)).map(({ status }) => status)).toEqual(['rejected', 'pending']);
  });

  test('no amount, one below a cent, or one that is no number is refused', async () => {
    for (const amount of [null, 0, 0.004, -5, 'much']) expect([amount, (await team[0].user.call('POST', PATH, paid(harbor, { amount }))).status]).toEqual([amount, 400]);
  });

  test.each(['submitted', 'approved'])('what was %s stays as it is', async (status) => {
    const id = status === 'approved' ? await approved(team[0], harbor, manager) : await enter(team[0], harbor, { status });
    const before = await row(id);
    for (const values of [{ amount: 1 }, { name: 'Taxi' }, { expense_date: '2026-03-05' }, { psa_project: quay }, { is_rebilled: true }, { status: 'draft' }]) {
      for (const who of [team[0].user, manager.user, lead.user, finance.user, app.owner]) expect((await change(who, id, values)).ok, `${who.email} ${JSON.stringify(values)}`).toBe(false);
    }
    expect(await row(id)).toEqual(before);
    if (status === 'approved') expectOk(await sendBack(manager.user, id), 'send back');
    else expectOk(await decide(team[0].user, id, 'recall'), 'recall');
    expect(await row(id)).toMatchObject({ status: 'draft', approver: null });
    expectOk(await change(team[0].user, id, { amount: 1 }), 'change');
  });

  test('without an approval that waits, a submitted one goes back through an administrator alone', async () => {
    const id = await enter(team[0], harbor, { status: 'submitted' });
    await app.database.query(`update sys_approval_request set status = 'recalled' where record_id = '${id}'`);
    for (const { user } of [team[0], manager, lead, finance]) expect((await change(user, id, { status: 'rejected' })).ok, user.email).toBe(false);
    for (const values of [{ status: 'approved' }, { status: 'draft' }, { status: 'rejected', amount: 1 }]) expect((await change(admin.user, id, values)).ok, JSON.stringify(values)).toBe(false);
    expect(await row(id)).toMatchObject({ status: 'submitted', amount: 84.5 });
    expectOk(await change(admin.user, id, { status: 'rejected' }), 'reject');
    expectOk(await submit(team[0], id), 'submit again');
    expect((await pendingOf(id)).people).toEqual([manager.id]);
  });

  test('several that are submitted together each go to the manager of their own project', async () => {
    const ids = [await enter(team[0], harbor), await enter(team[0], quay), await enter(team[0], harbor)];
    for (const answer of await Promise.all(ids.map((id) => submit(team[0], id)))) expectOk(answer, 'submit');
    expect(await Promise.all(ids.map(async (id) => (await row(id))!.approver))).toEqual([manager.id, next.id, manager.id]);
    const { data } = expectOk(await team[0].user.call('POST', `${PATH}/import`, { format: 'json', rows: [harbor, quay].map((project) => paid(project, { name: 'Imported', status: 'submitted' })) }), 'import');
    expect(data).toMatchObject({ ok: 2, errors: 0 });
    expect(await app.database.query(`select psa_project, approver, owner_id from psa_expense where name = 'Imported' order by approver = '${next.id}'`)).toEqual([
      { psa_project: harbor, approver: manager.id, owner_id: team[0].id }, { psa_project: quay, approver: next.id, owner_id: team[0].id },
    ]);
  });
});

describe('an expense is that of who paid', () => {
  test('nobody enters one for somebody else, or hands theirs over', async () => {
    for (const who of [manager, lead, finance, admin]) {
      const answer = await who.user.call('POST', PATH, paid(harbor, { name: 'For them', owner_id: team[0].id }));
      if (answer.ok) expect((await row((answer.data.record ?? answer.data).id))!.owner, who.user.email).toBe(who.id);
    }
    expect(await app.database.query(`select id from psa_expense where name = 'For them' and owner_id = '${team[0].id}'`)).toEqual([]);
    const id = await enter(team[0], harbor);
    for (const who of [team[0].user, app.owner]) await change(who, id, { owner_id: team[1].id });
    expect((await row(id))!.owner).toBe(team[0].id);
  });

  test('nobody else changes, submits or deletes a draft', async () => {
    const id = await enter(team[0], harbor);
    const before = await row(id);
    for (const { user } of [team[1], manager, lead, finance, admin]) {
      for (const values of [{ amount: 1 }, { status: 'submitted' }, { status: 'approved' }]) expect((await change(user, id, values)).ok, user.email).toBe(false);
      expect((await user.call('DELETE', `${PATH}/${id}`)).ok, user.email).toBe(false);
    }
    expect(await row(id)).toEqual(before);
    expect(said(await submit(admin, id))).toEqual([403, 'FORBIDDEN', 'An expense is changed, submitted and deleted only by the person who paid. Its approver approves or rejects it from their Inbox.']);
  });

  test('on a project that they reach, while it takes expenses', async () => {
    const closed = await staffedProject(app, manager, [team[0]], 'Over');
    const draft = await enter(team[0], closed.id);
    expect(said(await team[3].user.call('POST', PATH, paid(closed.id)))).toEqual([403, 'FORBIDDEN', 'You are not on this project. Ask its project manager to add you, or choose another one.']);
    expect((await change(team[3].user, await enter(team[3], harbor), { psa_project: closed.id })).status).toBe(403);
    const elsewhere = await enter(team[0], harbor);
    const done = await approved(team[0], closed.id, manager);
    for (const status of ['completed', 'closed']) expectOk(await manager.user.call('PATCH', `/data/psa_project/${closed.id}`, { status }), status);
    expect(said(await team[0].user.call('POST', PATH, paid(closed.id)))).toEqual([409, 'RECORD_LOCKED', 'Over is Closed or Cancelled, so it takes no new expenses. Choose an open project.']);
    expect(said(await change(team[0].user, elsewhere, { psa_project: closed.id }))).toEqual([409, 'RECORD_LOCKED', 'Over is Closed or Cancelled, so it takes no new expenses. Choose an open project.']);
    expect(said(await sendBack(manager.user, done))).toEqual([409, 'RECORD_LOCKED', 'The project is Closed or Cancelled and takes no expenses any more, so this one stays approved.']);
    expect((await row(done))!.status).toBe('approved');
    expect(said(await submit(team[0], draft))).toEqual([409, 'RECORD_LOCKED', 'Over is Closed or Cancelled, so this expense cannot be submitted. Keep it as a draft, or move it to an open project.']);
    expectOk(await change(team[0].user, draft, { psa_project: harbor, status: 'submitted' }), 'move and submit');
    expect((await row(draft))!.approver).toBe(manager.id);
  });

  test('who left the team still submits or clears a draft', async () => {
    const project = await staffedProject(app, manager, [team[0]], 'Left the team');
    const [kept, cleared] = [await enter(team[0], project.id), await enter(team[0], project.id)];
    const staffing = await one(`select id as v from psa_project_member where psa_project = '${project.id}' and person = '${team[0].id}'`);
    expectOk(await manager.user.call('DELETE', `/data/psa_project_member/${staffing}`), 'take off the team');
    expectOk(await submit(team[0], kept), 'submit');
    expectOk(await team[0].user.call('DELETE', `${PATH}/${cleared}`), 'clear');
  });
});

describe('nobody approves their own expense', () => {
  test('a project manager\'s own goes to a project director', async () => {
    const id = await enter(manager, harbor, { status: 'submitted' });
    expect((await row(id))!.approver).toBeNull();
    expect((await asked(id)).map(({ people }) => people)).toEqual([[lead.id]]);
    expect((await decide(manager.user, id, 'approve')).status).toBe(403);
    expect((await app.owner.call('POST', `/approvals/requests/${(await pendingOf(id)).id}/reassign`, { to: manager.id })).ok, 'handed to them').toBe(false);
    expect((await change(manager.user, id, { status: 'approved' })).ok).toBe(false);
    expect((await row(id))!.status).toBe('submitted');
    expectOk(await decide(lead.user, id, 'approve'), 'approve');
  });

  test('with no project director left, an administrator is asked, and not for their own', async () => {
    const project = await staffedProject(app, lead, [], 'Managed by the director');
    const id = await enter(lead, project.id, { status: 'submitted' });
    expect((await row(id))!.approver).toBeNull();
    const { people: askedOnes } = await pendingOf(id);
    expect(askedOnes).toContain(other.id);
    expect(askedOnes).not.toContain(lead.id);
    expect((await decide(lead.user, id, 'approve')).status).toBe(403);
    expectOk(await decide(other.user, id, 'approve'), 'approve');
  });

  test('nobody writes the decision, not even an administrator, or makes an expense that is approved', async () => {
    for (const who of [team[0], manager, lead, admin]) {
      for (const status of ['approved', 'rejected']) expect((await who.user.call('POST', PATH, paid(harbor, { status }))).ok, `${who.user.email} ${status}`).toBe(false);
    }
    const id = await enter(team[0], harbor);
    expect((await change(team[0].user, id, { status: 'approved' })).ok).toBe(false);
    for (const who of [team[0].user, app.owner]) await change(who, id, { approver: team[0].id });
    expectOk(await submit(team[0], id), 'submit');
    for (const who of [team[0], manager, lead, admin]) expect((await change(who.user, id, { status: 'approved' })).ok, who.user.email).toBe(false);
    expect(await row(id)).toMatchObject({ status: 'submitted', approver: manager.id });
  });
});

describe('a new manager', () => {
  test('is asked for what was a draft, and what waits goes to them once it is recalled and submitted again', async () => {
    const project = await staffedProject(app, manager, [team[0]], 'Handed over, waiting');
    const draft = await enter(team[0], project.id);
    const waiting = await enter(team[0], project.id, { status: 'submitted' });
    // It waits with a project director, so its person is told nothing.
    const theirs = await enter(manager, project.id, { status: 'submitted' });
    expect((await pendingOf(theirs)).people).toEqual([lead.id]);
    await handOver(project.id);
    expectOk(await submit(team[0], draft), 'submit');
    expect((await asked(draft)).map(({ people }) => people)).toEqual([[next.id]]);
    expect([await reads(manager.user, draft), await reads(next.user, draft)]).toEqual([404, 200]);

    // PLATFORM-GAP objectstack-ai/objectstack#47724: until then it stays with the former manager, who reads what they are to decide. The new one reads it too.
    expect((await asked(waiting)).map(({ people }) => people)).toEqual([[manager.id]]);
    expect([await reads(manager.user, waiting), await reads(next.user, waiting)]).toEqual([200, 200]);
    // Their person is told how it reaches the new one, and only about the one that waits.
    const told = () => app.database.query(`select title, body_md, action_url from sys_inbox_message where body_md like '%Handed over, waiting%'`);
    await expect.poll(told, { timeout: 15_000 }).toEqual([{
      title: 'Your expense waits with the former project manager: Train',
      body_md: 'The project Handed over, waiting has another manager now. Recall the expense and submit it again: it then goes to the new one, or to a project director when that is you.',
      action_url: `/psa_expense/${waiting}`,
    }]);
    const first = (await pendingOf(waiting)).id;
    expectOk(await decide(team[0].user, waiting, 'recall'), 'recall');
    expect([await reads(manager.user, waiting), await reads(next.user, waiting)]).toEqual([404, 404]);
    expectOk(await submit(team[0], waiting), 'submit again');
    expect((await pendingOf(waiting)).people).toEqual([next.id]);
    expect([await reads(manager.user, waiting), await reads(next.user, waiting)]).toEqual([404, 200]);
    expect((await manager.user.call('GET', `/approvals/requests/${first}`)).status).toBe(404);
    expectOk(await decide(next.user, waiting, 'approve'), 'approve');
  });

  test('reads what an administrator hands to them, and the former one no longer does', async () => {
    const project = await staffedProject(app, manager, [team[0]], 'Handed on');
    const id = await enter(team[0], project.id, { status: 'submitted' });
    await handOver(project.id);
    expect([await reads(manager.user, id), await reads(next.user, id)]).toEqual([200, 200]);
    expectOk(await app.owner.call('POST', `/approvals/requests/${(await pendingOf(id)).id}/reassign`, { to: next.id }), 'hand on');
    expect([await reads(manager.user, id), await reads(next.user, id)]).toEqual([404, 200]);
    expect([await listed(manager.user, [id]), await listed(next.user, [id])]).toEqual([[], [id]]);
    expect((await decide(manager.user, id, 'approve')).ok).toBe(false);
    expectOk(await decide(next.user, id, 'approve'), 'approve');
    expect([await reads(manager.user, id), await reads(next.user, id)]).toEqual([404, 200]);
  });

  test('reads what was approved before, and sends it back. The former one reads nothing of it, and cannot', async () => {
    const project = await staffedProject(app, manager, [team[0]], 'Handed over, approved');
    const ids = [await approved(team[0], project.id, manager), await approved(team[0], project.id, manager, { amount: 20 })];
    const own = await enter(manager, project.id, { name: 'Mine' });
    const request = (await asked(ids[0]))[0].id;
    expect(await listed(manager.user, [...ids, own])).toEqual([...ids, own].sort());
    await handOver(project.id);
    expect(await listed(next.user, [...ids, own])).toEqual([...ids].sort());
    expect(await listed(manager.user, [...ids, own])).toEqual([own]);
    for (const id of ids) expect([await reads(manager.user, id), await reads(next.user, id)]).toEqual([404, 200]);
    expect((await sendBack(manager.user, ids[0])).ok).toBe(false);
    expectOk(await sendBack(next.user, ids[0], 'The receipt says 48.50'), 'send back');
    expect(await row(ids[0])).toMatchObject({ status: 'draft', approver: null, reason: 'The receipt says 48.50' });
    expectOk(await change(team[0].user, ids[0], { amount: 48.5, status: 'submitted' }), 'correct and submit');
    expect(await row(ids[0])).toMatchObject({ status: 'submitted', approver: next.id, reason: null });
    // The history still says who approved it at the time.
    const { data } = expectOk(await team[0].user.call('GET', `/approvals/requests/${request}/actions`), 'decisions');
    expect(JSON.stringify(data)).toContain(manager.id);
  });
});

describe('who reads an expense', () => {
  test('a team member their own alone, a project manager what is submitted or approved on the projects they manage, and the others all', async () => {
    const mine = await enter(team[0], harbor, { name: 'Mine' });
    const draft = await enter(team[1], harbor);
    const rejected = await enter(team[1], harbor, { status: 'submitted' });
    expectOk(await decide(manager.user, rejected, 'reject'), 'reject');
    const waiting = await enter(team[1], harbor, { status: 'submitted' });
    const done = await approved(team[1], harbor, manager);
    const elsewhere = await approved(team[1], quay, next);
    const all = [mine, draft, rejected, waiting, done, elsewhere];
    const expected: [Person, string[]][] = [
      [team[0], [mine]], [team[1], [draft, rejected, waiting, done, elsewhere]], [team[2], []],
      [manager, [waiting, done]], [next, [elsewhere]], // also on the team of Harbor, which opens none
      [lead, all], [finance, all], [admin, all],
    ];
    for (const [{ user }, ids] of expected) {
      expect(await listed(user, all), user.email).toEqual([...ids].sort());
      for (const id of all) expect([id, await reads(user, id)], user.email).toEqual([id, ids.includes(id) ? 200 : 404]);
      const sum = expectOk(await user.call('POST', `${PATH}/query`, { where: { id: { $in: all } }, aggregations: [{ function: 'count', alias: 'n' }] }), 'count');
      expect(Number(sum.data.records[0]?.n ?? 0), user.email).toBe(ids.length);
    }
  });

  test('a position beside another takes nothing away, and who loses it reads only what is their own', async () => {
    const [both] = await people(app, 1, 'psa_project_manager');
    const assign = (position: string, id = both.id) => app.owner.create('sys_user_position', { user_id: id, position });
    const id = await approved(team[1], harbor, manager);
    expect(await reads(both.user, id)).toBe(404);
    for (const position of ['psa_finance', 'psa_delivery_lead']) {
      const given = await assign(position);
      expect(await reads(both.user, id), position).toBe(200);
      expectOk(await app.owner.call('DELETE', `/data/sys_user_position/${given.id}`), 'take away');
      expect(await reads(both.user, id), `${position} taken away`).toBe(404);
    }
    for (const who of [admin, other]) {
      expect(await reads(who.user, id), who.user.email).toBe(200);
      const given = await assign('psa_project_manager', who.id);
      expect(await reads(who.user, id), `${who.user.email} as a project manager too`).toBe(200);
      expectOk(await app.owner.call('DELETE', `/data/sys_user_position/${given.id}`), 'take away');
    }
  });

  test('an administrator without a position reads no amount', async () => {
    const id = await approved(team[1], harbor, manager, { amount: 77.77 });
    const { data } = expectOk(await app.owner.call('GET', `${PATH}/${id}`), 'read');
    expect(data.record ?? data).toMatchObject({ name: 'Train' });
    for (const answer of [data, (await app.owner.call('GET', `/approvals/requests/${(await asked(id))[0].id}`)).data, (await app.owner.call('POST', '/data/sys_activity/query', { where: { record_id: id } })).data]) {
      expect(JSON.stringify(answer)).not.toContain('77.77');
    }
  });
});

describe('up to the day through which time is closed', () => {
  const closed = '2026-04-15';
  const refusedFor = (day: string) => [409, 'RECORD_LOCKED', `Time is closed through ${closed}, so expenses of ${day} can no longer be added, changed, moved or deleted. Enter them on a later day, or ask a project accountant to open that day again.`];
  let inside: string;
  let outside: string;
  let bin: string;
  const all = () => app.database.query(`select * from psa_expense where expense_date >= '2026-04-01' and expense_date < '2026-05-01' order by id`);
  beforeAll(async () => {
    await openAll();
    inside = await enter(team[2], harbor, { expense_date: closed });
    outside = await enter(team[2], harbor, { expense_date: '2026-04-16' });
    const gone = await enter(team[2], harbor, { expense_date: '2026-04-10' });
    bin = expectOk(await team[2].user.call('DELETE', `${PATH}/${gone}`), 'delete').data.recycleBinEntryId;
    await closeThrough(closed);
  });
  afterAll(openAll);

  test.each([
    ['added', () => team[2].user.call('POST', PATH, paid(harbor, { expense_date: closed })), closed],
    ['added as submitted', () => team[2].user.call('POST', PATH, paid(harbor, { expense_date: '2026-04-01', status: 'submitted' })), '2026-04-01'],
    ['changed', () => change(team[2].user, inside, { amount: 1 }), closed],
    ['renamed', () => change(team[2].user, inside, { name: 'Taxi' }), closed],
    ['rebilled or not', () => change(team[2].user, inside, { is_rebilled: true }), closed],
    ['changed as it is submitted', () => change(team[2].user, inside, { amount: 1, status: 'submitted' }), closed],
    ['moved to an open day', () => change(team[2].user, inside, { expense_date: '2026-04-17' }), closed],
    ['moved there from an open day', () => change(team[2].user, outside, { expense_date: '2026-04-14' }), '2026-04-14'],
    ['moved to another project', () => change(team[2].user, inside, { psa_project: quay }), closed],
    ['deleted', () => team[2].user.call('DELETE', `${PATH}/${inside}`), closed],
    ['brought back from the recycle bin', () => app.owner.call('POST', `${PATH}/recycle-bin/${bin}/restore`), '2026-04-10'],
  ] as [string, () => Promise<Answer>, string][])('none is %s', async (_, write, day) => {
    const before = await all();
    expect(said(await write())).toEqual(refusedFor(day));
    expect(await all()).toEqual(before);
  });

  test('also not by several in one call, an import or a copy', async () => {
    const before = await all();
    const { data } = expectOk(await team[2].user.call('POST', `${PATH}/import`, { format: 'json', rows: [paid(harbor, { expense_date: closed })] }), 'import');
    expect([data.ok, data.results[0].error]).toEqual([0, expect.stringContaining(`Time is closed through ${closed}`)]);
    // The object takes no several changes in one call, so these do not get as far as the rule.
    for (const [path, body] of [
      [`${PATH}/createMany`, [paid(harbor, { expense_date: closed })]],
      [`${PATH}/updateMany`, { records: [{ id: inside, data: { amount: 1 } }] }],
      ['/batch', { operations: [{ object: 'psa_expense', action: 'update', id: inside, data: { amount: 1 } }] }],
    ] as [string, unknown][]) expect((await team[2].user.call('POST', path, body)).status, path).toBe(405);
    expect((await team[2].user.call('POST', `${PATH}/${inside}/clone`, {})).ok).toBe(false);
    expect(await all()).toEqual(before);
  });

  test('what was entered before is still submitted, approved or rejected, and is not sent back', async () => {
    expectOk(await submit(team[2], inside), 'submit');
    expectOk(await decide(manager.user, inside, 'reject'), 'reject');
    expectOk(await submit(team[2], inside), 'submit again');
    expectOk(await decide(manager.user, inside, 'approve'), 'approve');
    expect(said(await sendBack(manager.user, inside))).toEqual([409, 'RECORD_LOCKED', `Time is closed through ${closed}, and this expense is of ${closed}, so it stays approved. A project accountant can open that day again.`]);
    expect(await row(inside)).toMatchObject({ status: 'approved', reason: null });
    await closeThrough('2026-04-14');
    expectOk(await sendBack(manager.user, inside), 'once its day is open again');
    expectOk(await change(team[2].user, inside, { amount: 1 }), 'correct');
    await closeThrough(closed);
  });

  test('on the day after, all of it goes on', async () => {
    const id = await enter(team[2], harbor, { expense_date: '2026-04-16' });
    expectOk(await change(team[2].user, id, { expense_date: '2026-04-17', amount: 3 }), 'change');
    expectOk(await team[2].user.call('DELETE', `${PATH}/${id}`), 'delete');
  });
});

describe('an expense that is submitted or approved is not deleted', () => {
  test('by anybody, an administrator included, and a draft is, by its person', async () => {
    const waiting = await enter(team[0], harbor, { status: 'submitted' });
    const done = await approved(team[0], harbor, manager);
    for (const { user } of [team[0], manager, lead, finance, admin, other]) {
      for (const id of [waiting, done]) {
        expect((await user.call('DELETE', `${PATH}/${id}`)).ok, user.email).toBe(false);
        for (const [path, body] of [
          [`${PATH}/deleteMany`, { ids: [id] }],
          [`${PATH}/batch`, { operation: 'delete', records: [{ id }] }],
          ['/batch', { operations: [{ object: 'psa_expense', action: 'delete', id }] }],
        ] as [string, unknown][]) expect((await user.call('POST', path, body)).status, path).toBe(405);
      }
    }
    expect([(await row(waiting))?.status, (await row(done))?.status]).toEqual(['submitted', 'approved']);
    expect(said(await team[0].user.call('DELETE', `${PATH}/${done}`))).toEqual([409, 'RECORD_LOCKED', "An approved expense is not deleted. To correct it, ask the project's manager or a project director to choose Send Back on it."]);
    const draft = await enter(team[0], harbor);
    expectOk(await team[0].user.call('DELETE', `${PATH}/${draft}`), 'delete a draft');
    expect(await row(draft)).toBeUndefined();
  });

  test('nor with its project', async () => {
    const project = await staffedProject(app, manager, [team[0]], 'Not deleted');
    const id = await approved(team[0], project.id, manager);
    expect((await app.owner.call('DELETE', `/data/psa_project/${project.id}`)).ok).toBe(false);
    expect((await row(id))?.status).toBe('approved');
    expect(await app.database.query(`select id from psa_project where id = '${project.id}'`)).toHaveLength(1);
  });
});

describe('an approved expense is sent back', () => {
  test('with a reason, which its person reads in a message and on the expense', async () => {
    const id = await approved(team[0], harbor, manager, { name: 'Sent back' });
    for (const reason of [null, '  ', 'x'.repeat(1001)]) expect((await sendBack(manager.user, id, reason)).status).toBe(400);
    expectOk(await sendBack(manager.user, id, 'The receipt is missing'), 'send back');
    expect(await row(id)).toMatchObject({ status: 'draft', approver: null, reason: 'The receipt is missing' });
    const told = () => app.database.query(`select id from sys_inbox_message where user_id = '${team[0].id}' and title = 'Your expense was sent back: Sent back' and body_md like '%The receipt is missing%'`);
    await expect.poll(async () => (await told()).length, { timeout: 15_000 }).toBe(1);
  });

  test('by a project director too, and by nobody else', async () => {
    const id = await approved(team[0], harbor, manager);
    for (const { user } of [team[0], team[1], next, finance, admin]) expect((await sendBack(user, id)).ok, user.email).toBe(false);
    for (const values of [{ status: 'draft' }, { status: 'submitted' }, { status: 'rejected' }, { status: 'draft', sent_back_reason: 'Mine' }]) {
      for (const user of [team[0].user, app.owner]) expect((await change(user, id, values)).ok, JSON.stringify(values)).toBe(false);
    }
    expect(await row(id)).toMatchObject({ status: 'approved', reason: null });
    expectOk(await sendBack(lead.user, id), 'a project director');

    const own = await approved(manager, harbor, lead);
    expect(said(await sendBack(manager.user, own))).toEqual([403, 'FORBIDDEN', 'Nobody sends back their own expense. Ask a project director.']);
    for (const status of ['draft', 'submitted']) {
      const open = await enter(team[0], harbor, { status });
      expect((await sendBack(manager.user, open)).ok, status).toBe(false);
      expect((await row(open))!.status).toBe(status);
    }
  });
});

describe('at the same moment', () => {
  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
  /** Both have begun and wait for a row, the first one first. */
  const oneAfterTheOther = async (held: string, first: () => Promise<Answer>, second: () => Promise<Answer>) => {
    let answers!: [Promise<Answer>, Promise<Answer>];
    await app.database.atOnce(async (database) => {
      await database.query(held);
      const begun = first();
      await wait(1_000);
      answers = [begun, second()];
      await wait(1_000);
    });
    return Promise.all(answers);
  };
  const holds = (table: string, id: string) => `select id from ${table} where id = '${id}' for no key update`;
  beforeAll(openAll);

  test('a submission and a change of the amount: what the manager is asked for is what was submitted', async () => {
    const id = await enter(team[0], harbor);
    const [submitted, changed] = await oneAfterTheOther(holds('psa_expense', id), () => submit(team[0], id), () => change(team[0].user, id, { amount: 999 }));
    expectOk(submitted, 'submit');
    expect(changed.ok).toBe(false);
    expect((await row(id))!.amount).toBe(84.5);
    const later = await enter(team[0], harbor);
    const [first, second] = await oneAfterTheOther(holds('psa_expense', later), () => change(team[0].user, later, { amount: 999 }), () => submit(team[0], later));
    expectOk(first, 'change');
    expect(said(second)).toEqual([409, 'CONCURRENT_UPDATE', 'This expense has just been changed somewhere else. Load it again, and repeat your change if it is still needed.']);
    expect(await row(later)).toMatchObject({ amount: 999, status: 'draft' });
  });

  test('ten submissions of one expense ask once', async () => {
    const id = await enter(team[0], harbor);
    const answers = await Promise.all(Array.from({ length: 10 }, () => submit(team[0], id)));
    expect(answers.filter(({ status }) => status >= 500)).toEqual([]);
    expect((await asked(id)).map(({ status, people }) => [status, people])).toEqual([['pending', [manager.id]]]);
  });

  test('a submission and its deletion: what was submitted stays', async () => {
    const id = await enter(team[0], harbor);
    const [submitted, deleted] = await oneAfterTheOther(holds('psa_expense', id), () => submit(team[0], id), () => team[0].user.call('DELETE', `${PATH}/${id}`));
    expectOk(submitted, 'submit');
    expect(deleted.ok).toBe(false);
    expect((await row(id))?.status).toBe('submitted');
  });

  test('a change of manager and a submission: the new one is asked', async () => {
    const project = await staffedProject(app, manager, [team[0]], 'While submitting');
    const id = await enter(team[0], project.id);
    const [handed, submitted] = await oneAfterTheOther(
      holds('psa_project', project.id), () => lead.user.call('PATCH', `/data/psa_project/${project.id}`, { project_manager: next.id }), () => submit(team[0], id),
    );
    expectOk(handed, 'another manager');
    expectOk(submitted, 'submit');
    expect((await asked(id)).map(({ people }) => people)).toEqual([[next.id]]);
  });

  test('everybody submits and enters while the manager changes, and nobody waits for anybody for ever', async () => {
    const project = await staffedProject(app, manager, team, 'All at once');
    const ids = await Promise.all(team.flatMap((person) => [0, 1].map(() => enter(person, project.id))));
    const answers = await Promise.all([
      lead.user.call('PATCH', `/data/psa_project/${project.id}`, { project_manager: next.id }),
      ...ids.map((id, at) => submit(team[Math.floor(at / 2)], id)),
      ...team.map((person) => person.user.call('POST', PATH, paid(project.id, { status: 'submitted' }))),
      ...team.map((person) => person.user.call('POST', '/data/psa_time_entry', { psa_project: project.id, entry_date: DAY, hours: 1 })),
    ]);
    for (const answer of answers) expectOk(answer, 'all at once');
    for (const { id, approver } of await app.database.query<{ id: string; approver: string }>(`select id, approver from psa_expense where psa_project = '${project.id}'`)) {
      expect([manager.id, next.id]).toContain(approver);
      expect((await asked(id)).map(({ status, people }) => [status, people])).toEqual([['pending', [approver]]]);
    }
  });

  describe('time is closed', () => {
    const close = (day: string) => finance.user.action('psa_settings', 'close_time', { day, waiting: 0 }, settings);
    const day = '2026-06-10';
    test.each([
      ['a new expense', () => team[0].user.call('POST', PATH, paid(harbor, { expense_date: day }))],
      ['a change', (id) => change(team[0].user, id, { amount: 1 })],
      ['a move to that day', (_, open) => change(team[0].user, open, { expense_date: day })],
      ['a deletion', (id) => team[0].user.call('DELETE', `${PATH}/${id}`)],
      ['sending back', (_, __, done) => sendBack(manager.user, done)],
    ] as [string, (id: string, open: string, done: string) => Promise<Answer>][])('and %s comes after it: it is refused', async (_, write) => {
      await openAll();
      const id = await enter(team[0], harbor, { expense_date: day });
      const open = await enter(team[0], harbor, { expense_date: '2026-06-11' });
      const done = await approved(team[0], harbor, manager, { expense_date: day });
      const all = () => app.database.query(`select * from psa_expense where expense_date >= '2026-06-01' and expense_date < '2026-07-01' order by id`);
      const before = await all();
      const [closing, written] = await oneAfterTheOther(holds('psa_settings', settings), () => close(day), () => write(id, open, done));
      expectOk(closing, 'close');
      expect([written.status, written.code]).toEqual([409, 'RECORD_LOCKED']);
      expect(await all()).toEqual(before);
    });
  });
});
