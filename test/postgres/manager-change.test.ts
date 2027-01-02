// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp } from '../kit/app';
import { daysOfEachTest } from '../kit/days';
import { people, staffedProject, type Person } from '../kit/people';
import { fieldsFor } from './access.table';

/** A project gets another manager: who reads what was approved on it, and who sends it back. Rule 9 of docs/phases/02/design.md, for hours and for expenses. */
let app: RunningApp;
const dated = daysOfEachTest();
let former: Person; // manages each project first
let next: Person; // manages it after that
let lead: Person;
let ana: Person;
let bo: Person;
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  [former, next] = await people(app, 2, 'psa_project_manager');
  [lead] = await people(app, 1, 'psa_delivery_lead');
  [ana, bo] = await people(app, 2, 'psa_team_member');
});
afterAll(() => app?.stop());

const sql = <Row extends object>(text: string) => app.database.query<Row>(text);
const handOver = (project: string, to = next) => lead.user.call('PATCH', `/data/psa_project/${project}`, { project_manager: to.id });
const handedOver = async (project: string, to = next) => {
  expectOk(await handOver(project, to), 'another manager');
  expect(await sql(`select project_manager from psa_project where id = '${project}'`)).toEqual([{ project_manager: to.id }]);
};
const requestsOf = (id: string) => sql<{ id: string; status: string; people: string }>(`select id, status, pending_approvers as people from sys_approval_request where record_id = '${id}' order by created_at, id`);
const decide = async (who: Person, id: string, decision: 'approve' | 'reject') =>
  who.user.call('POST', `/approvals/requests/${(await requestsOf(id)).find((one) => one.status === 'pending')!.id}/${decision}`, { comment: 'test' });
const status = async (who: Person, object: string, id: string) => (await who.user.call('GET', `/data/${object}/${id}`)).status;
/** What of these somebody finds in a list, and how many of them they are told there are. */
const found = async (who: Person, object: string, where: object) => {
  const query = async (body: object) => expectOk(await who.user.call('POST', `/data/${object}/query`, { where, ...body }), 'query').data.records as Record<string, any>[];
  const ids = (await query({ limit: 1000 })).map(({ id }) => id as string).sort();
  expect(Number((await query({ aggregations: [{ function: 'count', alias: 'n' }] }))[0]?.n ?? 0), 'the count').toBe(ids.length);
  return ids;
};

const KINDS = {
  timesheet: {
    object: 'psa_timesheet',
    button: 'send_back',
    /** A draft of this person, in the week of that day. */
    draft: async (person: Person, project: string, day: string) => {
      const { psa_timesheet } = await person.user.create('psa_time_entry', { psa_project: project, entry_date: day, hours: 8 });
      return psa_timesheet as string;
    },
  },
  expense: {
    object: 'psa_expense',
    button: 'send_back_expense',
    draft: async (person: Person, project: string, day: string) =>
      (await person.user.create('psa_expense', { name: 'Train', psa_project: project, expense_date: day, amount: 84.5 })).id,
  },
};

describe.each(Object.entries(KINDS))('of an approved %s', (kind, { object, button, draft }) => {
  const submit = (person: Person, id: string) => person.user.call('PATCH', `/data/${object}/${id}`, { status: 'submitted' });
  const sendBack = (who: Person, id: string, reason = 'Friday belongs to another project') => who.user.action(object, button, { reason }, id);
  const stored = async (id: string) => (await sql(`select status, approver, sent_back_reason as reason from ${object} where id = '${id}'`))[0];
  const approved = async (person: Person, project: string, by: Person, day = dated('2026-03-04')) => {
    const id = await draft(person, project, day);
    expectOk(await submit(person, id), 'submit');
    expectOk(await decide(by, id, 'approve'), 'approve');
    expect(await stored(id)).toMatchObject({ status: 'approved' });
    return id;
  };

  test('the new manager finds what was approved before them and sends it back, and it then comes to them', async () => {
    const project = await staffedProject(app, former, [ana, bo], `Taken over, ${kind}`);
    const ids = [await approved(ana, project.id, former), await approved(ana, project.id, former, dated('2026-03-11')), await approved(bo, project.id, former)].sort();
    const own = await approved(former, project.id, lead);
    const here = { psa_project: project.id };
    expect([await found(former, object, here), await found(next, object, here)]).toEqual([[...ids, own].sort(), []]);
    await handedOver(project.id);

    expect(await found(next, object, here)).toEqual([...ids, own].sort());
    // Of the former manager their own alone.
    expect(await found(former, object, here)).toEqual([own]);
    for (const id of ids) expect([await status(former, object, id), await status(next, object, id), await status(lead, object, id)]).toEqual([404, 200, 200]);
    const exported = async (who: Person) => (expectOk(await who.user.call('GET', `/data/${object}/export?format=json`), 'export').data as { id: string }[]).map(({ id }) => id).filter((id) => ids.includes(id)).sort();
    expect([await exported(former), await exported(next)]).toEqual([[], ids]);

    const [id] = ids;
    const person = (await sql<{ owner_id: string }>(`select owner_id from ${object} where id = '${id}'`))[0].owner_id === ana.id ? ana : bo;
    expect((await sendBack(former, id)).status).toBe(404);
    expect(await stored(id)).toMatchObject({ status: 'approved', approver: former.id });
    expectOk(await sendBack(next, id), 'send back');
    expect(await stored(id)).toEqual({ status: 'draft', approver: null, reason: 'Friday belongs to another project' });
    // A draft is its person's alone.
    expect([await status(former, object, id), await status(next, object, id)]).toEqual([404, 404]);
    expectOk(await submit(person, id), 'submit again');
    expect(await stored(id)).toEqual({ status: 'submitted', approver: next.id, reason: null });
    const [first, second] = await requestsOf(id);
    expect([second.status, second.people]).toEqual(['pending', next.id]);
    expect([await status(former, object, id), await status(next, object, id)]).toEqual([404, 200]);
    expectOk(await decide(next, id, 'approve'), 'approve');

    // The history says who approved it at the time, and who did after that.
    const approver = async (request: string) =>
      (expectOk(await person.user.call('GET', `/approvals/requests/${request}/actions`), 'decisions').data as { action: string; actor_id: string }[]).filter(({ action }) => action === 'approve').map(({ actor_id }) => actor_id);
    expect([await approver(first.id), await approver(second.id)]).toEqual([[former.id], [next.id]]);
  });

  test('nobody sends back their own, also not as the new manager', async () => {
    const project = await staffedProject(app, former, [next], `Their own, ${kind}`);
    const id = await approved(next, project.id, former);
    await handedOver(project.id);
    const answer = await sendBack(next, id);
    expect([answer.status, answer.code]).toEqual([403, 'FORBIDDEN']);
    expect(await stored(id)).toMatchObject({ status: 'approved', reason: null });
    expectOk(await sendBack(lead, id), 'a project director does');
  });

  test('a former manager who is a project director goes on reading it, until they are no longer one', async () => {
    const [both] = await people(app, 1, 'psa_project_manager');
    const project = await staffedProject(app, both, [ana], `Director, ${kind}`);
    const id = await approved(ana, project.id, both);
    const { id: position } = await app.owner.create('sys_user_position', { user_id: both.id, position: 'psa_delivery_lead' });
    await handedOver(project.id);
    expect(await status(both, object, id)).toBe(200);
    expectOk(await app.owner.call('DELETE', `/data/sys_user_position/${position}`), 'take away');
    expect(await status(both, object, id)).toBe(404);
  });

  test('who only works on projects since reads nothing of what they approved as a project manager', async () => {
    const [once] = await people(app, 1, 'psa_project_manager');
    const project = await staffedProject(app, once, [ana], `Once a manager, ${kind}`);
    const id = await approved(ana, project.id, once);
    await handedOver(project.id);
    const [{ id: position }] = await sql<{ id: string }>(`select id from sys_user_position where user_id = '${once.id}'`);
    await app.owner.create('sys_user_position', { user_id: once.id, position: 'psa_team_member' });
    expectOk(await app.owner.call('DELETE', `/data/sys_user_position/${position}`), 'take away');
    expect([await status(once, object, id), await found(once, object, { id })]).toEqual([404, []]);
  });

  test('whoever is no longer asked and no longer manages reads nothing, whoever handed the request on', async () => {
    const project = await staffedProject(app, former, [ana, bo], `Reassigned, ${kind}`);
    const ids = await Promise.all([ana, bo].map((person) => draft(person, project.id, dated('2026-03-04'))));
    for (const [at, id] of ids.entries()) expectOk(await submit([ana, bo][at], id), 'submit');
    await handedOver(project.id);
    // PLATFORM-GAP objectstack-ai/objectstack#47724: what waits stays with the former manager. Both read it until then.
    for (const id of ids) expect([await status(former, object, id), await status(next, object, id)]).toEqual([200, 200]);
    for (const [at, [by, to]] of ([[app.owner, next], [former.user, lead]] as const).entries()) {
      const [request] = await requestsOf(ids[at]);
      expectOk(await by.call('POST', `/approvals/requests/${request.id}/reassign`, { to: to.id }), 'hand on');
      expect(await stored(ids[at]), 'the field still names the former one').toMatchObject({ approver: former.id });
      expect([await status(former, object, ids[at]), await status(next, object, ids[at])]).toEqual([404, 200]);
      expect((await decide(former, ids[at], 'approve')).ok).toBe(false);
      expectOk(await decide(to, ids[at], 'approve'), 'approve');
      expect([await status(former, object, ids[at]), await status(next, object, ids[at])]).toEqual([404, 200]);
    }
  });

  test('one that the former manager rejected is no longer theirs to read either', async () => {
    const project = await staffedProject(app, former, [ana], `Rejected, ${kind}`);
    const id = await draft(ana, project.id, dated('2026-03-04'));
    expectOk(await submit(ana, id), 'submit');
    expectOk(await decide(former, id, 'reject'), 'reject');
    expect(await status(former, object, id)).toBe(kind === 'timesheet' ? 200 : 404);
    await handedOver(project.id);
    // Nor is it the new one's, who was never asked about it.
    expect([await status(former, object, id), await status(next, object, id)]).toEqual([404, 404]);
  });

  test('also on a project that is cancelled', async () => {
    const project = await staffedProject(app, former, [ana], `Cancelled, ${kind}`);
    const id = await approved(ana, project.id, former);
    await handedOver(project.id);
    expectOk(await next.user.call('PATCH', `/data/psa_project/${project.id}`, { status: 'cancelled' }), 'cancel');
    expect([await status(former, object, id), await status(next, object, id)]).toEqual([404, 200]);
  });

  test('a position beside Project Manager takes nothing away, and who manages with Project Team Member alone only decides', async () => {
    const project = await staffedProject(app, former, [ana, bo], `Positions, ${kind}`);
    const ids = [await approved(ana, project.id, former), await draft(bo, project.id, dated('2026-03-04'))];
    const all = { id: { $in: ids } };
    const [both] = await people(app, 1, 'psa_project_manager');
    for (const position of ['psa_finance', 'psa_delivery_lead']) {
      const given = await app.owner.create('sys_user_position', { user_id: both.id, position });
      expect(await found(both, object, all), position).toEqual([...ids].sort());
      expectOk(await app.owner.call('DELETE', `/data/sys_user_position/${given.id}`), 'take away');
      expect(await found(both, object, all), `${position} taken away`).toEqual([]);
    }
    const [user] = await app.users(1, 'admin_full_access');
    const [{ id: admin }] = await sql<{ id: string }>(`select id from sys_user where email = '${user.email}'`);
    await app.owner.create('sys_user_position', { user_id: admin, position: 'psa_project_manager' });
    expect(await found({ user, id: admin }, object, all), 'an administrator').toEqual([...ids].sort());

    await handedOver(project.id, ana);
    expectOk(await submit(bo, ids[1]), 'submit');
    expect(await status(ana, object, ids[1]), 'while they are asked').toBe(200);
    expectOk(await decide(ana, ids[1], 'approve'), 'approve');
    expect(await status(ana, object, ids[1]), 'after that').toBe(404);
    expect((await sendBack(ana, ids[1])).status).toBe(404);
  });

  test('a project with 400 of them changes hands in one moment: each reader finds all of them or none', async () => {
    const project = await staffedProject(app, former, [ana], `Many, ${kind}`);
    const one = await approved(ana, project.id, former);
    // Copies of the approved one, each on a week of its own, long ago.
    const day = kind === 'timesheet' ? ['period_start', 'period_end'] : ['expense_date'];
    const moved = day.map((field) => `'${field}', (t.${field} - n * interval '7 days')::date`).join(', ');
    await sql(`insert into ${object} select (jsonb_populate_record(t, jsonb_build_object('id', t.id || '-' || n, ${moved}))).* from ${object} t, generate_series(1, 399) n where t.id = '${one}'`);
    const here = { psa_project: project.id };
    const count = async (who: Person) => (await found(who, object, here)).length;
    expect([await count(former), await count(next)]).toEqual([400, 0]);

    let changing = true;
    const seen = { former: new Set<number>(), next: new Set<number>() };
    const watch = async (name: keyof typeof seen, who: Person) => {
      while (changing) {
        const { data } = expectOk(await who.user.call('POST', `/data/${object}/query`, { where: here, aggregations: [{ function: 'count', alias: 'n' }] }), 'count');
        seen[name].add(Number(data.records[0]?.n ?? 0));
      }
    };
    const watching = [watch('former', former), watch('next', next)];
    await handedOver(project.id).finally(() => (changing = false));
    await Promise.all(watching);
    for (const counts of Object.values(seen)) expect([...counts].filter((n) => n !== 0 && n !== 400)).toEqual([]);
    expect([await count(former), await count(next)]).toEqual([0, 400]);
  });

  describe('in the same moment', () => {
    /** Both wait for the project, the first one before the second. */
    const oneAfterTheOther = async (project: string, first: () => Promise<Answer>, second: () => Promise<Answer>) => {
      let answers!: [Promise<Answer>, Promise<Answer>];
      await app.database.atOnce(async (database) => {
        await database.query(`select id from psa_project where id = '${project}' for no key update`);
        const one = first();
        await new Promise((done) => setTimeout(done, 1_500));
        answers = [one, second()];
        await new Promise((done) => setTimeout(done, 1_500));
      });
      return Promise.all(answers);
    };

    test('the project changes hands first, and then the former manager sends nothing back', async () => {
      const project = await staffedProject(app, former, [ana], `Hands first, ${kind}`);
      const id = await approved(ana, project.id, former);
      const [handed, sent] = await oneAfterTheOther(project.id, () => handOver(project.id), () => sendBack(former, id));
      expectOk(handed, 'another manager');
      expect([sent.status, sent.code]).toEqual([403, 'FORBIDDEN']);
      expect(await stored(id)).toMatchObject({ status: 'approved', reason: null });
      expect([await status(former, object, id), await status(next, object, id)]).toEqual([404, 200]);
    });

    test('the former manager sends it back first, and its next submission goes to the new one', async () => {
      const project = await staffedProject(app, former, [ana], `Back first, ${kind}`);
      const id = await approved(ana, project.id, former);
      const [sent, handed] = await oneAfterTheOther(project.id, () => sendBack(former, id), () => handOver(project.id));
      expectOk(sent, 'send back');
      expectOk(handed, 'another manager');
      expect(await stored(id)).toMatchObject({ status: 'draft', approver: null });
      expectOk(await submit(ana, id), 'submit again');
      expect(await stored(id)).toMatchObject({ status: 'submitted', approver: next.id });
    });
  });
});

test('the hours follow their timesheet through every door, without their cost', async () => {
  const project = await staffedProject(app, former, [ana], 'Every door');
  const sheet = await KINDS.timesheet.draft(ana, project.id, dated('2026-03-04'));
  expectOk(await ana.user.call('PATCH', `/data/psa_timesheet/${sheet}`, { status: 'submitted' }), 'submit');
  expectOk(await decide(former, sheet, 'approve'), 'approve');
  const [{ id: entry }] = await sql<{ id: string }>(`select id from psa_time_entry where psa_timesheet = '${sheet}'`);
  // What a project manager is given of both: nothing of what they cost.
  const reads = async (who: Person) => {
    const post = async (path: string, body: object) => expectOk(await who.user.call('POST', path, body), path).data;
    const entries = await found(who, 'psa_time_entry', { psa_project: project.id });
    const exported = expectOk(await who.user.call('GET', '/data/psa_time_entry/export?format=json'), 'export').data as { id: string }[];
    const sum = await post('/data/psa_time_entry/query', { where: { psa_project: project.id }, aggregations: [{ function: 'sum', field: 'hours', alias: 'n' }] });
    const chart = await post('/analytics/query', { cube: 'psa_time_entry', measures: ['hours_sum'], where: { psa_project: project.id } });
    const history = await post('/data/sys_activity/query', { where: { record_id: { $in: [sheet, entry] } }, limit: 50 });
    const hits = expectOk(await who.user.call('GET', '/search?q=Every%20door&limit=100'), 'search').data.hits as { id: string }[];
    return {
      one: await status(who, 'psa_time_entry', entry), entries, exported: exported.some(({ id }) => id === entry), sum: Number(sum.records[0]?.n ?? 0),
      chart: Number(Object.values(chart.rows[0] ?? {})[0] ?? 0), history: history.records.map((row: { summary: string }) => row.summary).sort(), found: hits.some(({ id }) => id === sheet),
    };
  };
  const ALL = { one: 200, entries: [entry], exported: true, sum: 8, chart: 8, history: ['Approved · Timesheet Review', 'Submitted for approval'], found: true };
  const NOTHING = { one: 404, entries: [], exported: false, sum: 0, chart: 0, history: [], found: false };
  expect(await reads(former)).toEqual(ALL);
  expect(await reads(next)).toEqual(NOTHING);
  await handedOver(project.id);
  expect(await reads(former)).toEqual(NOTHING);
  // Who decided stays with those who were asked, and the directors. The new manager reads it on the timesheet.
  expect(await reads(next)).toEqual({ ...ALL, history: [] });
  expect((expectOk(await next.user.call('GET', `/data/psa_timesheet/${sheet}`), 'the timesheet').data.record as { approver: string }).approver).toBe(former.id);
  for (const [object, id] of [['psa_timesheet', sheet], ['psa_time_entry', entry]]) {
    const { data } = expectOk(await next.user.call('GET', `/data/${object}/${id}`), object);
    const fields = Object.keys(data.record ?? data);
    expect(fields).toEqual(expect.arrayContaining(fieldsFor(object, ['manager'])));
    expect(fields.filter((field) => /cost/.test(field))).toEqual([]);
    // They read it, and change nothing of it.
    expect((await next.user.call('PATCH', `/data/${object}/${id}`, { notes: 'Changed' })).ok).toBe(false);
    expect((await next.user.call('DELETE', `/data/${object}/${id}`)).ok).toBe(false);
  }
});
