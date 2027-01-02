import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp } from '../kit/app';
import { daysOfEachTest } from '../kit/days';
import { inPeople, people, staffedProject, type Person } from '../kit/people';

let app: RunningApp;
const dated = daysOfEachTest();
let before: Person; // manages a project first
let after: Person; // manages it next
let lead: Person; // the only delivery lead until the tests that need another one
let team: Person[];
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  [before, after] = await people(app, 2, 'psa_project_manager');
  [lead] = await people(app, 1, 'psa_delivery_lead');
  team = await people(app, 6, 'psa_team_member');
});
afterAll(() => app?.stop());

interface Sheet { id: string; status: string; approver: string | null; entered_by: string | null }
const sheetsOf = (project: string) =>
  app.database.query<Sheet & { owner_id: string }>(`select id, owner_id, status, approver, entered_by from psa_timesheet where psa_project = '${project}'`);
const sheet = async (id: string) => (await app.database.query<Sheet>(`select id, status, approver, entered_by from psa_timesheet where id = '${id}'`))[0];
/** Who is asked about a timesheet, for each of its requests. */
const asked = async (id: string) => {
  const rows = await app.database.query<{ id: string; status: string; pending_approvers: string | null }>(
    `select id, status, pending_approvers from sys_approval_request where record_id = '${id}' order by created_at`,
  );
  return rows.map((row) => ({ id: row.id, status: row.status, people: (row.pending_approvers ?? '').split(',').filter(Boolean).sort() }));
};
const book = (person: Person, project: string, day = dated('2026-03-04')) =>
  person.user.call('POST', '/data/psa_time_entry', { psa_project: project, entry_date: day, hours: 8 });
/** Books a day and answers the id of the timesheet it stands on. */
const week = async (person: Person, project: string) => {
  expectOk(await book(person, project), 'book');
  return (await sheetsOf(project)).find((one) => one.owner_id === person.id)!.id;
};
const submit = (person: Person['user'], id: string) => person.call('PATCH', `/data/psa_timesheet/${id}`, { status: 'submitted' });
const decide = (person: Person['user'], request: string, action: 'approve' | 'reject' | 'recall') =>
  person.call('POST', `/approvals/requests/${request}/${action}`, { comment: 'test' });
/** What a person is served of a timesheet, of a request, and whether it stands in their Inbox. */
const reach = async ({ user, id }: Person, sheetId: string, request: string) => {
  const inbox = expectOk(await user.call('GET', `/approvals/requests?status=pending&approverId=${id}`), 'read the Inbox').data as { id: string }[];
  return {
    timesheet: (await user.call('GET', `/data/psa_timesheet/${sheetId}`)).status,
    request: (await user.call('GET', `/approvals/requests/${request}`)).status,
    inbox: inbox.some((row) => row.id === request),
  };
};
const NOTHING = { timesheet: 404, request: 404, inbox: false };
const EVERYTHING = { timesheet: 200, request: 200, inbox: true };

/** `after` is staffed as a project manager beside `before`, who stays the manager until `leave`. */
const join = async (project: string) => {
  const [row] = await app.database.query<{ psa_project_job: string }>(`select psa_project_job from psa_project_member where psa_project = '${project}' limit 1`);
  const staffing = { psa_project: project, person: after.id, responsibility: 'project_manager', psa_project_job: row.psa_project_job };
  await inPeople(app, after);
  return lead.user.call('POST', '/data/psa_project_member', staffing);
};
const leave = async (project: string) => {
  const [row] = await app.database.query<{ id: string }>(`select id from psa_project_member where psa_project = '${project}' and person = '${before.id}'`);
  return lead.user.call('DELETE', `/data/psa_project_member/${row.id}`);
};
const changeManager = async (project: string): Promise<Answer[]> => [await join(project), await leave(project)];
const changed = async (project: string) => {
  for (const answer of await changeManager(project)) expectOk(answer, 'change the manager');
  expect(await app.database.query(`select project_manager from psa_project where id = '${project}'`)).toEqual([{ project_manager: after.id }]);
};

describe('the approver is who manages the project when the hours are submitted', () => {
  test('a draft has none, and who managed the project before gets nothing', async () => {
    const project = await staffedProject(app, before, team, 'Changed before');
    const id = await week(team[0], project.id);
    expect(await sheet(id)).toMatchObject({ status: 'draft', approver: null, entered_by: team[0].id });
    await changed(project.id);
    expectOk(await submit(team[0].user, id), 'submit');
    expect((await sheet(id)).approver).toBe(after.id);
    const [request, ...more] = await asked(id);
    expect([request.status, request.people, more]).toEqual(['pending', [after.id], []]);
    expect(await reach(before, id, request.id)).toEqual(NOTHING);
    expect((await decide(before.user, request.id, 'approve')).status).toBe(404);
    expect(await reach(after, id, request.id)).toEqual(EVERYTHING);
    expectOk(await decide(after.user, request.id, 'approve'), 'approve');
    expect((await sheet(id)).status).toBe('approved');
  });

  test('hours that are taken back and submitted again go to the new manager, and the old one loses them', async () => {
    const project = await staffedProject(app, before, team, 'Taken back');
    const id = await week(team[0], project.id);
    expectOk(await submit(team[0].user, id), 'submit');
    const [first] = await asked(id);
    expect(await reach(before, id, first.id)).toEqual(EVERYTHING);
    await changed(project.id);
    expectOk(await decide(team[0].user, first.id, 'recall'), 'recall');
    expect(await sheet(id)).toMatchObject({ status: 'draft', approver: null });
    expect(await reach(before, id, first.id)).toEqual(NOTHING);
    expectOk(await submit(team[0].user, id), 'submit again');
    const second = (await asked(id))[1];
    expect(second.people).toEqual([after.id]);
    expect(await reach(before, id, second.id)).toEqual(NOTHING);
    expectOk(await decide(after.user, second.id, 'reject'), 'reject');
    expect((await sheet(id)).status).toBe('rejected');
  });
});

test('after a change of manager the previous one can hand the request on to the new one', async () => {
  const project = await staffedProject(app, before, team, 'Handed on');
  const id = await week(team[0], project.id);
  expectOk(await submit(team[0].user, id), 'submit');
  const [request] = await asked(id);
  await changed(project.id);
  expectOk(await before.user.call('POST', `/approvals/requests/${request.id}/reassign`, { to: after.id }), 'hand on');
  expect((await asked(id)).map((one) => one.people)).toEqual([[after.id]]);
  expect((await sheet(id)).approver).toBe(before.id);
  expectOk(await decide(after.user, request.id, 'approve'), 'approve');
  expect((await sheet(id)).status).toBe('approved');
});

test('a week is not submitted in the call that makes it, since it has no hours yet, and goes to the project manager after them', async () => {
  const project = await staffedProject(app, before, team, 'Made submitted');
  const made = { psa_project: project.id, period_start: dated('2026-03-02'), period_end: dated('2026-03-08'), status: 'submitted' };
  const answer = await team[0].user.call('POST', '/data/psa_timesheet', made);
  expect([answer.status, answer.code]).toEqual([400, 'VALIDATION_FAILED']);
  expect(await app.database.query(`select id from psa_timesheet where psa_project = '${project.id}'`)).toEqual([]);
  const id = await week(team[0], project.id);
  expectOk(await submit(team[0].user, id), 'submit');
  expect(await sheet(id)).toMatchObject({ status: 'submitted', approver: before.id, entered_by: team[0].id });
  expect((await asked(id)).map((request) => request.people)).toEqual([[before.id]]);
});

test('a week that moves to another project and is submitted there goes to the manager of that one', async () => {
  const from = await staffedProject(app, before, team, 'Moved from');
  const to = await staffedProject(app, after, team, 'Moved to');
  const id = await week(team[0], from.id);
  // Not both in one save: the hours get other rates there.
  expect((await team[0].user.call('PATCH', `/data/psa_timesheet/${id}`, { psa_project: to.id, status: 'submitted' })).code).toBe('RECORD_LOCKED');
  expect([(await sheet(id)).approver, await asked(id)]).toEqual([null, []]);
  expectOk(await team[0].user.call('PATCH', `/data/psa_timesheet/${id}`, { psa_project: to.id }), 'move');
  expectOk(await submit(team[0].user, id), 'submit');
  expect((await sheet(id)).approver).toBe(after.id);
  const requests = await asked(id);
  expect(requests.map((request) => request.people)).toEqual([[after.id]]);
});

describe('nobody approves what is their own, or what they entered', () => {
  test('with nobody left, an administrator who is not one of them is asked', async () => {
    const [user] = await app.users(1);
    const [member] = await app.database.query<{ id: string; organization_id: string; user_id: string }>(
      `select m.id, m.organization_id, m.user_id from sys_member m join sys_user u on u.id = m.user_id where u.email = '${user.email}'`,
    );
    const promotion = { memberId: member.id, organizationId: member.organization_id, role: 'admin' };
    expectOk(await app.owner.call('POST', '/auth/organization/update-member-role', promotion), 'make them an administrator');

    // The only delivery lead manages this project, and an administrator has entered the week for them.
    const project = await staffedProject(app, lead, [], 'Nobody left');
    const entered = await app.owner.create('psa_timesheet', { psa_project: project.id, owner_id: lead.id, period_start: dated('2026-03-02'), period_end: dated('2026-03-08') });
    await app.owner.create('psa_time_entry', { psa_timesheet: entered.id, psa_project: project.id, entry_date: dated('2026-03-04'), hours: 8 });
    expectOk(await submit(lead.user, entered.id), 'submit');
    const [request] = await asked(entered.id);
    expect(request.people).toEqual([member.user_id]);
    for (const one of [lead.user, app.owner]) {
      const refused = await decide(one, request.id, 'approve');
      expect([refused.ok, refused.status], one.email).toEqual([false, 403]);
    }
    expect((await sheet(entered.id)).status).toBe('submitted');
    expectOk(await decide(user, request.id, 'approve'), 'approve');
    expect((await sheet(entered.id)).status).toBe('approved');
  });

  test('a project manager\'s own week goes to a delivery lead', async () => {
    const project = await staffedProject(app, before, [], 'Own week');
    const id = await week(before, project.id);
    expectOk(await submit(before.user, id), 'submit');
    expect((await sheet(id)).approver).toBeNull();
    const [request] = await asked(id);
    expect(request.people).toEqual([lead.id]);
    expect((await decide(before.user, request.id, 'approve')).status).toBe(403);
    // Also not when somebody hands it to them.
    expect((await app.owner.call('POST', `/approvals/requests/${request.id}/reassign`, { to: before.id })).ok).toBe(false);
    expect((await sheet(id)).status).toBe('submitted');
    expect(await reach(lead, id, request.id)).toEqual(EVERYTHING);
    expectOk(await decide(lead.user, request.id, 'approve'), 'approve');
    expect((await sheet(id)).status).toBe('approved');
  });

  test('what the project manager entered for somebody else goes to a delivery lead', async () => {
    // Only an administrator can open a timesheet for somebody else. This one manages the project as well.
    const [{ id }] = await app.database.query<{ id: string }>(`select id from sys_user where email = '${app.owner.email}'`);
    expectOk(await app.owner.call('POST', '/data/sys_user_position', { user_id: id, position: 'psa_project_manager' }), 'assign');
    const project = await staffedProject(app, { user: app.owner, id }, team, 'Entered for them');
    const entered = await app.owner.create('psa_timesheet', { psa_project: project.id, owner_id: team[0].id, period_start: dated('2026-03-02'), period_end: dated('2026-03-08') });
    expect((await sheet(entered.id)).entered_by).toBe(id);
    expect(await week(team[0], project.id)).toBe(entered.id);
    expectOk(await submit(team[0].user, entered.id), 'submit');
    expect((await sheet(entered.id)).approver).toBeNull();
    const [request] = await asked(entered.id);
    expect(request.people).toEqual([lead.id]);
    expect((await decide(app.owner, request.id, 'approve')).status).toBe(403);
    expect((await app.owner.call('POST', `/approvals/requests/${request.id}/reassign`, { to: id })).ok).toBe(false);
    expect((await sheet(entered.id)).status).toBe('submitted');
    expectOk(await decide(lead.user, request.id, 'approve'), 'approve');
  });

  test('nobody writes who entered a timesheet or who approves it', async () => {
    const project = await staffedProject(app, before, team, 'Read-only');
    const values = { psa_project: project.id, period_start: dated('2026-03-02'), period_end: dated('2026-03-08'), entered_by: team[1].id, approver: team[1].id };
    const answer = await team[0].user.call('POST', '/data/psa_timesheet', values);
    if (answer.ok) expect((await sheetsOf(project.id))[0]).toMatchObject({ entered_by: team[0].id, approver: null });
    const id = answer.ok ? (await sheetsOf(project.id))[0].id : await week(team[0], project.id);
    for (const who of [team[0].user, app.owner]) {
      await who.call('PATCH', `/data/psa_timesheet/${id}`, { entered_by: team[1].id, approver: team[1].id });
      expect(await sheet(id)).toMatchObject({ entered_by: team[0].id, approver: null });
    }
  });
});

test('only the person submits their hours', async () => {
  const project = await staffedProject(app, before, team, 'Not theirs');
  const id = await week(team[0], project.id);
  for (const [who, status] of [[before.user, 404], [lead.user, 403], [team[1].user, 404], [app.owner, 403]] as const) {
    expect((await submit(who, id)).status, who.email).toBe(status);
  }
  // Nor by taking them over in the same call.
  const [{ id: admin }] = await app.database.query<{ id: string }>(`select id from sys_user where email = '${app.owner.email}'`);
  expect((await app.owner.call('PATCH', `/data/psa_timesheet/${id}`, { status: 'submitted', owner_id: admin })).status).toBe(403);
  // Nor in the call that makes the timesheet.
  const made = { psa_project: project.id, owner_id: team[1].id, period_start: dated('2026-03-02'), period_end: dated('2026-03-08'), status: 'submitted' };
  expect((await before.user.call('POST', '/data/psa_timesheet', made)).status).toBe(403);
  const answer = await app.owner.call('POST', '/data/psa_timesheet', made);
  expect([answer.status, answer.message]).toEqual([403, 'A timesheet is submitted by the person whose hours it holds. Ask them to submit it.']);
  expect((await sheetsOf(project.id)).map((one) => one.status)).toEqual(['draft']);
  expectOk(await submit(team[0].user, id), 'submit');
});

describe('in the same moment', () => {
  test('a new manager is not passed over by hours that are submitted while the change is being saved', async () => {
    const project = await staffedProject(app, before, team, 'While submitting');
    const id = await week(team[0], project.id);
    expectOk(await join(project.id), 'staff the new manager');
    let change!: Promise<Answer>;
    let submitted!: Promise<Answer>;
    // The project is held, so that both have begun and wait: first the change, then the submission.
    await app.database.atOnce(async (database) => {
      await database.query(`select id from psa_project where id = '${project.id}' for no key update`);
      change = leave(project.id);
      await new Promise((done) => setTimeout(done, 1_500));
      submitted = submit(team[0].user, id);
      await new Promise((done) => setTimeout(done, 1_500));
    });
    expectOk(await change, 'change the manager');
    expectOk(await submitted, 'submit');
    expect((await sheet(id)).approver).toBe(after.id);
    expect((await asked(id)).map((request) => request.people)).toEqual([[after.id]]);
  });

  test('when everybody submits while the manager changes, each week has one request, and it goes to the approver named on it', async () => {
    const project = await staffedProject(app, before, team, 'All at once');
    const ids = await Promise.all(team.map((person) => week(person, project.id)));
    const [changes, ...answers] = await Promise.all([changeManager(project.id), ...ids.map((id, i) => submit(team[i].user, id))]);
    for (const answer of [...changes, ...answers]) expectOk(answer, 'submit or change the manager');
    for (const id of ids) {
      const { approver } = await sheet(id);
      expect([before.id, after.id]).toContain(approver);
      expect((await asked(id)).map((request) => [request.status, request.people])).toEqual([['pending', [approver]]]);
    }
  });

  test('the approval of the old manager and the change each happen once', async () => {
    const project = await staffedProject(app, before, team, 'While approving');
    const ids = await Promise.all(team.map((person) => week(person, project.id)));
    for (const [i, id] of ids.entries()) expectOk(await submit(team[i].user, id), 'submit');
    const requests = await Promise.all(ids.map(async (id) => (await asked(id))[0].id));
    const [changes, ...answers] = await Promise.all([changeManager(project.id), ...requests.map((id) => decide(before.user, id, 'approve'))]);
    for (const answer of [...changes, ...answers]) expectOk(answer, 'approve or change the manager');
    expect((await sheetsOf(project.id)).map((one) => one.status)).toEqual(Array(6).fill('approved'));
    // 6 people, 8 hours each, an hour costs 50.
    const [seen] = await app.database.query<{ project_manager: string; actual_labor_cost: string }>(
      `select p.project_manager, c.actual_labor_cost from psa_project p join psa_project_cost c on c.psa_project = p.id where p.id = '${project.id}'`,
    );
    expect([seen.project_manager, Number(seen.actual_labor_cost)]).toEqual([after.id, 2400]);
  });

  test('hours that are submitted and hours that are booked do not block each other', async () => {
    const projects = [await staffedProject(app, before, team, 'One'), await staffedProject(app, before, team, 'Two')];
    const ids = await Promise.all(team.map((person) => Promise.all(projects.map((project) => week(person, project.id)))));
    const answers = await Promise.all(team.flatMap((person, i) => projects.flatMap((project, k) => [
      book(person, project.id, dated('2026-03-05')),
      submit(person.user, ids[i][k]),
      book(person, project.id, dated('2026-03-06')),
    ])));
    // A booking that comes after the submission is refused, because the week is submitted.
    expect(answers.filter((answer) => !answer.ok && answer.code !== 'RECORD_LOCKED').map((answer) => `${answer.status} ${answer.code} ${answer.message}`)).toEqual([]);
    for (const [at, id] of ids.flat().entries()) {
      expect(await sheet(id)).toMatchObject({ status: 'submitted', approver: before.id });
      expect((await asked(id)).map((request) => [request.status, request.people])).toEqual([['pending', [before.id]]]);
      // The day that was there, and each of the two that was accepted, 8 hours each: on the timesheet, and on what the approver was sent.
      const [first, , last] = answers.slice(at * 3);
      const hours = 8 * (1 + Number(first.ok) + Number(last.ok));
      const [seen] = await app.database.query<{ total_hours: string; payload_json: string }>(
        `select total_hours, payload_json from psa_timesheet t join sys_approval_request r on r.record_id = t.id where t.id = '${id}'`,
      );
      expect([Number(seen.total_hours), Number(JSON.parse(seen.payload_json).total_hours)]).toEqual([hours, hours]);
    }
  });
});
