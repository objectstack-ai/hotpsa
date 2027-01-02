import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import config from './objectstack.config.js';

/**
 * The business facts of HotPSA on the real engine: who sees which project, what an hour
 * costs, who approves it, and when it counts toward the project.
 */
type Rec = Record<string, any>;
type Person = { token: string; id: string };

let stack: VerifyStack;
let admin: string;
let finance: Person, lead: Person, manager: Person, consultant: Person, outsider: Person;
let customer: Rec, card: Rec, project: Rec, job: Rec;

const insert = (object: string, doc: Rec, as: string): Promise<Rec> => stack.hooks.run(object, 'insert', doc, { as });
const update = (object: string, doc: Rec, as: string): Promise<Rec> => stack.hooks.run(object, 'update', doc, { as });
const row = async (object: string, id: string): Promise<Rec> => (await stack.rows(object, { id }))[0]!;
const costOf = async (): Promise<Rec> => (await stack.rows('psa_project_cost', { psa_project: project.id }))[0]!;
const served = async (who: Person, object: string, id: string): Promise<{ status: number; record: Rec }> => {
  const res = await stack.apiAs(who.token, 'GET', `/data/${object}/${id}`);
  const body: any = await res.json().catch(() => ({}));
  const data = body?.data ?? body;
  return { status: res.status, record: data?.record ?? data };
};
const person = async (email: string, name: string, position?: string): Promise<Person> => {
  const token = await stack.signUp(email, undefined, name);
  const ctx = await stack.contextFor(token);
  const id = String(ctx.userId);
  if (position) {
    await stack.seed('sys_user_position', [{ user_id: id, position, ...(ctx.tenantId ? { organization_id: String(ctx.tenantId) } : {}) }]);
  }
  return { token, id };
};
const decide = async (sheetId: string, as: string, action: 'approve' | 'reject' | 'recall'): Promise<number> => {
  const [request] = await stack.rows('sys_approval_request', { record_id: sheetId, status: 'pending' });
  expect(request, 'an approval request is open').toBeTruthy();
  return (await stack.apiAs(as, 'POST', `/approvals/requests/${request!.id}/${action}`, { comment: 'test' })).status;
};
const bookDay = (day: string, hours: number, as: Person = consultant): Promise<Rec> =>
  insert('psa_time_entry', { psa_project: project.id, entry_date: day, hours }, as.token);

beforeAll(async () => {
  stack = await bootStack(config, { automation: true, artifact: 'dist/objectstack.json' });
  admin = await stack.signIn();
  lead = await person('lead@psa.test', 'Lena Lead', 'psa_delivery_lead');
  finance = await person('finance@psa.test', 'Fiona Finance', 'psa_finance');
  manager = await person('pm@psa.test', 'Paul Manager', 'psa_project_manager');
  consultant = await person('consultant@psa.test', 'Cora Consultant', 'psa_team_member');
  outsider = await person('outsider@psa.test', 'Omar Outsider', 'psa_team_member');
  customer = await insert('psa_customer', { name: 'Test Customer' }, manager.token);
  card = await insert('psa_rate_card', { name: 'Consultant', cost_rate: 50, bill_rate: 100 }, finance.token);
  project = await insert('psa_project', { name: 'Test Rollout', psa_customer: customer.id, kind: 'delivery', billing_type: 'time_and_materials', planned_revenue: 10000 }, manager.token);
  for (const { id: user } of [manager, consultant]) await insert('psa_person', { user }, finance.token);
  job = await insert('psa_project_job', { psa_project: project.id, rate_card: card.id }, manager.token);
  const [managing] = await stack.rows('psa_project_member', { psa_project: project.id });
  await update('psa_project_member', { id: managing!.id, psa_project_job: job.id }, manager.token);
  await insert('psa_project_member', { psa_project: project.id, person: consultant.id, responsibility: 'consultant', psa_project_job: job.id }, manager.token);
  await update('psa_project', { id: project.id, status: 'active' }, manager.token);
}, 120_000);

afterAll(async () => { await stack?.stop(); });

describe('projects', () => {
  it('need a customer, unless they are internal', async () => {
    await expect(insert('psa_project', { name: 'No customer', kind: 'delivery', billing_type: 'fixed_fee' }, manager.token)).rejects.toThrow(/Customer/);
    expect((await insert('psa_project', { name: 'Internal', kind: 'internal' }, manager.token)).id).toBeTruthy();
  });

  it('take their manager and team from the staffing', async () => {
    const p = await row('psa_project', project.id);
    expect(p.project_manager).toBe(manager.id);
    expect([...p.team_members].sort()).toEqual([manager.id, consultant.id].sort());
    await expect(insert('psa_project_member', { psa_project: project.id, person: consultant.id, responsibility: 'architect', psa_project_job: job.id }, manager.token))
      .rejects.toThrow(/already/);
  });

  it('are seen by their team and the delivery lead, and by nobody else', async () => {
    expect((await served(consultant, 'psa_project', project.id)).status).toBe(200);
    expect((await served(lead, 'psa_project', project.id)).status).toBe(200);
    expect((await served(outsider, 'psa_project', project.id)).status).not.toBe(200);
  });

  it('show their margin to Finance, the prices also to the manager and the delivery lead, and no money to the consultant', async () => {
    const { id: cost } = await costOf();
    expect((await served(finance, 'psa_project_cost', cost)).record).toMatchObject({ psa_project: project.id, gross_margin: 10000, gross_margin_percent: 100 });
    for (const who of [manager, lead, finance]) {
      const read = (await served(who, 'psa_project', project.id)).record;
      expect(read.planned_revenue).toBe(10000);
      for (const f of ['actual_labor_cost', 'gross_margin', 'gross_margin_percent']) expect(read, f).not.toHaveProperty(f);
    }
    for (const who of [manager, lead, consultant]) expect([403, 404]).toContain((await served(who, 'psa_project_cost', cost)).status);
    for (const who of [manager, lead]) {
      expect((await served(who, 'psa_rate_card', card.id)).record).not.toHaveProperty('cost_rate');
    }
    const seen = (await served(consultant, 'psa_project', project.id)).record;
    expect(seen.name).toBe('Test Rollout');
    for (const f of ['planned_revenue', 'actual_labor_cost', 'billable_labor_amount', 'gross_margin']) expect(seen, f).not.toHaveProperty(f);
    const cardSeen = (await served(consultant, 'psa_rate_card', card.id)).record;
    for (const f of ['cost_rate', 'bill_rate']) expect(cardSeen, f).not.toHaveProperty(f);
  });

  it('are edited by the delivery lead, and not by a team member', async () => {
    await update('psa_project', { id: project.id, description: 'Edited by the lead.' }, lead.token);
    await expect(update('psa_project', { id: project.id, description: 'x' }, consultant.token)).rejects.toThrow();
  });
});

describe('time', () => {
  it('finds or creates the week\'s timesheet, and costs it as its job says', async () => {
    const a = await row('psa_time_entry', (await bookDay('2026-03-04', 4)).id); // a Wednesday
    const b = await row('psa_time_entry', (await bookDay('2026-03-06', 2)).id);
    expect(b.psa_timesheet).toBe(a.psa_timesheet);
    expect(await row('psa_timesheet', a.psa_timesheet)).toMatchObject({
      period_start: '2026-03-02', period_end: '2026-03-08', owner_id: consultant.id, entered_by: consultant.id, approver: null, status: 'draft', total_hours: 6,
    });
    expect(a).toMatchObject({ cost_rate: 50, cost_amount: 200, bill_rate: 100, bill_amount: 400 });
  });

  it('stands on whole weeks, which the app itself does not change either', async () => {
    const made = (period_start: unknown) => stack.hooks.run('psa_timesheet', 'insert', { psa_project: project.id, owner_id: consultant.id, period_start }, { system: true });
    for (const [given, monday, sunday] of [['2025-10-16', '2025-10-13', '2025-10-19'], [new Date('2025-10-26T00:00:00Z'), '2025-10-20', '2025-10-26']] as const) {
      const { id } = (await made(given)) as Rec;
      expect(await row('psa_timesheet', id)).toMatchObject({ period_start: monday, period_end: sunday });
      await expect(stack.hooks.run('psa_timesheet', 'update', { id, period_end: monday }, { system: true })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(await row('psa_timesheet', id)).toMatchObject({ period_start: monday, period_end: sunday });
    }
  });

  it('is refused to someone not staffed on the project', async () => {
    await expect(bookDay('2026-03-04', 1, outsider)).rejects.toThrow();
  });

  it('counts toward the project only once its manager approves, and is locked from submission on', async () => {
    const entry = await row('psa_time_entry', (await bookDay('2026-03-11', 5)).id);
    const sheet = entry.psa_timesheet as string;
    const before = Number((await costOf()).actual_labor_cost ?? 0);
    await update('psa_timesheet', { id: sheet, status: 'submitted' }, consultant.token);
    expect((await row('psa_timesheet', sheet)).approver).toBe(manager.id);
    await expect(update('psa_time_entry', { id: entry.id, hours: 6 }, consultant.token)).rejects.toThrow();
    expect(Number((await costOf()).actual_labor_cost ?? 0)).toBe(before);
    expect(await decide(sheet, consultant.token, 'approve'), 'nobody approves their own').not.toBe(200);
    expect(await decide(sheet, manager.token, 'approve')).toBe(200);
    expect((await row('psa_timesheet', sheet)).status).toBe('approved');
    expect(Number((await costOf()).actual_labor_cost) - before).toBe(250);
    expect(Number((await row('psa_project', project.id)).billable_labor_amount)).toBe(500);
  });

  it('keeps the rates it was booked at when the rate card and the job change', async () => {
    const entry = await bookDay('2026-03-18', 1);
    await update('psa_rate_card', { id: card.id, cost_rate: 60 }, finance.token);
    await update('psa_project_job', { id: job.id, bill_rate: 120 }, manager.token);
    await update('psa_time_entry', { id: entry.id, hours: 2 }, consultant.token);
    expect(await row('psa_time_entry', entry.id)).toMatchObject({ cost_amount: 100, bill_amount: 200 });
    await update('psa_rate_card', { id: card.id, cost_rate: 50 }, finance.token);
    await update('psa_project_job', { id: job.id, bill_rate: 100 }, manager.token);
  });

  it('goes back to Draft on a recall, and can be corrected after a rejection', async () => {
    const entry = await row('psa_time_entry', (await bookDay('2026-03-25', 3)).id);
    const sheet = entry.psa_timesheet as string;
    await update('psa_timesheet', { id: sheet, status: 'submitted' }, consultant.token);
    expect(await decide(sheet, consultant.token, 'recall')).toBe(200);
    expect((await row('psa_timesheet', sheet)).status).toBe('draft');
    await update('psa_timesheet', { id: sheet, status: 'submitted' }, consultant.token);
    expect(await decide(sheet, manager.token, 'reject')).toBe(200);
    expect((await row('psa_timesheet', sheet)).status).toBe('rejected');
    await expect(update('psa_timesheet', { id: sheet, status: 'approved' }, manager.token)).rejects.toThrow();
  });

  it('sends a manager\'s own hours to a delivery lead', async () => {
    const entry = await row('psa_time_entry', (await bookDay('2026-04-01', 2, manager)).id);
    await update('psa_timesheet', { id: entry.psa_timesheet, status: 'submitted' }, manager.token);
    expect(await decide(entry.psa_timesheet, manager.token, 'approve')).not.toBe(200);
    expect(await decide(entry.psa_timesheet, lead.token, 'approve')).toBe(200);
  });

  it('cannot be submitted on a locked project, nor booked on a cancelled one', async () => {
    const entry = await row('psa_time_entry', (await bookDay('2026-04-08', 2)).id);
    await update('psa_project', { id: project.id, time_entry_locked: true }, manager.token);
    await expect(update('psa_timesheet', { id: entry.psa_timesheet, status: 'submitted' }, consultant.token)).rejects.toThrow(/locked/);
    await update('psa_project', { id: project.id, time_entry_locked: false, status: 'cancelled' }, manager.token);
    await expect(bookDay('2026-04-15', 1)).rejects.toThrow(/Cancelled/);
  });
});
