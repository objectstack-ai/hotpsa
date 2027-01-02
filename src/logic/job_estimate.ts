// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../objects/_hook-api.js';
import { roundToCent } from './money.js';
import { refId, todayIn } from './refs.js';
import { dayOf, refusal } from './values.js';

type Context = HookContext & { timezone?: string };
type Doc = Record<string, unknown>;

const given = (value: unknown): boolean => value !== null && value !== undefined && value !== '';
const num = (value: unknown): number => (given(value) ? Number(value) : 0);
/** Hours have two decimals. What a sum says after them is its error. */
const hoursOf = (value: number): number => Math.round(value * 100) / 100;
const isOver = (project: Doc | null): boolean => ['completed', 'closed', 'cancelled'].includes(String(project?.status ?? ''));
const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/**
 * Several records saved with one filter share one payload, and each would be given the numbers of the last. So that is refused. Of several that are saved
 * each with values of its own (`updateEach`), each has a payload of its own, and a filter that names it alone.
 */
function refuseSharedPayload(ctx: HookContext): void {
  const { options } = (ctx.input ?? {}) as { options?: { where?: { id?: { $in?: unknown[] } } } };
  if (ctx.dispatch?.mode === 'per-row' && options?.where?.id?.$in?.length !== 1) throw refusal('VALIDATION_FAILED');
}

/**
 * The hours and the amount left of a job, and what its estimate says, on a day (rules 13 to 17 of `docs/phases/02/design.md`).
 *
 * Nothing known is null, and not zero: nobody knows then what is left. An inactive job without budget hours and estimate has none left.
 */
function workOut(job: Doc, project: Doc | null, day: string, oldAfter: number): { hours_left: number | null; amount_left: number | null; estimate_mark: string | null } {
  const done = hoursOf(num(job.approved_hours) + num(job.submitted_hours));
  const type = project?.billing_type;
  let left: number | null;
  let mark: string | null = null;
  if (isOver(project)) {
    left = 0;
  } else if (given(job.expected_hours)) {
    const expected = num(job.expected_hours);
    left = Math.max(0, hoursOf(expected - done));
    if (done > expected) mark = 'used_up';
    else if (daysBetween(dayOf(job.estimated_on), day) > oldAfter && done > num(job.estimated_done_hours)) mark = 'out_of_date';
  } else if (given(job.budget_hours)) {
    left = Math.max(0, hoursOf(num(job.budget_hours) - done));
    mark = 'not_estimated';
  } else if (job.active === false) {
    left = 0;
  } else {
    left = null;
    mark = type === 'fixed_fee' ? 'missing' : 'no_forecast';
  }
  const billable = job.is_billable !== false && given(type) && type !== 'non_billable';
  return { hours_left: left, amount_left: !billable ? 0 : left === null ? null : roundToCent(left * num(job.bill_rate)), estimate_mark: mark };
}

/**
 * What `project_job_estimate` of `project_job_estimate.hook.ts` does. Whoever writes *Hours Left* enters an estimate; whatever else is saved, the
 * sums of the hours included, only works the numbers out again. `project_job_terms` holds the project by now, and with it every booking on the job.
 */
export async function keepEstimate(ctx: Context): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const input = ctx.input as Doc | undefined;
  if (!api || !input) return;
  refuseSharedPayload(ctx);
  const id = refId(((ctx.previous ?? {}) as Doc).id);
  const stored = ctx.event === 'beforeInsert' ? {} : await api.object('psa_project_job').findOne({
    where: { id },
    fields: [
      'id', 'psa_project', 'active', 'is_billable', 'bill_rate', 'budget_hours', 'approved_hours', 'submitted_hours', 'expected_hours', 'estimated_on',
      'estimated_done_hours',
    ],
  });
  if (!stored) return;
  const project = await api.object('psa_project').findOne({ where: { id: refId(stored.psa_project ?? input.psa_project) }, fields: ['id', 'status', 'billing_type', 'project_manager'] });
  const today = todayIn(ctx.timezone);
  const job: Doc = { ...stored };
  for (const key of ['active', 'is_billable', 'bill_rate', 'budget_hours']) if (key in input) job[key] = input[key];
  // Nobody but the app writes these sums, and the night the day for which it runs.
  if (ctx.session?.isSystem) for (const key of ['approved_hours', 'submitted_hours']) if (key in input) job[key] = input[key];
  const day = (ctx.session?.isSystem && dayOf(input.estimate_checked_on)) || today;
  // It only says for which day. Kept on the job, it would write a line into its history every night.
  delete input.estimate_checked_on;

  if ('hours_left' in input) {
    const entered = given(input.hours_left);
    if (entered && !(Number(input.hours_left) >= 0)) throw refusal('VALIDATION_FAILED', { reason: 'below_zero' });
    if (entered && isOver(project)) throw refusal('RECORD_LOCKED');
    const done = hoursOf(num(job.approved_hours) + num(job.submitted_hours));
    job.expected_hours = input.expected_hours = entered ? hoursOf(done + num(input.hours_left)) : null;
    job.estimated_on = input.estimated_on = entered ? today : null;
    job.estimated_done_hours = input.estimated_done_hours = entered ? done : null;
  }
  const [settings] = await api.object('psa_settings').find({ fields: ['id', 'estimate_old_after'], top: 1 });
  Object.assign(input, { project_manager: refId(project?.project_manager) || null }, workOut(job, project, day, num(settings?.estimate_old_after ?? 14)));
}

/** What `project_estimates` does: the jobs of a project that is over, is opened again, is billed in another way or gets another manager. The project is held, as it is being saved. */
export async function followProject(ctx: Context): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const input = (ctx.input ?? {}) as Doc;
  const previous = (ctx.previous ?? {}) as Doc;
  const id = refId(previous.id);
  if (!api || !id || !['status', 'billing_type', 'project_manager'].some((key) => key in input)) return;
  const jobs = await api.object('psa_project_job').find({ where: { psa_project: id }, fields: ['id'] });
  if (jobs.length === 0) return;
  const today = todayIn(ctx.timezone);
  await api.object('psa_project_job').updateEach(jobs.map((job) => ({ where: { id: String(job.id) }, data: { estimate_checked_on: today } })));
}

/** What `project_job_restored` does: the project may be over by now, or have another manager. `project_job_terms` holds it, and the record of cost is there by now. */
export async function takeJobAnew(ctx: Context): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const id = refId(((ctx.result ?? ctx.previous ?? {}) as Doc).id);
  if (api && id) await api.object('psa_project_job').update({ id, estimate_checked_on: todayIn(ctx.timezone) }, { where: { id } });
}

/**
 * The cost of the hours left of a job (rule 17): at the average cost of its approved hours, and where these come to zero at the usual cost of its rate
 * card. Without a cost there is none, which is not zero. `cost`: the record of cost as it is being saved.
 */
async function costLeft(api: HookApi, cost: Doc): Promise<{ cost_left: number | null; cost_left_estimated: boolean }> {
  const job = await api.object('psa_project_job').findOne({ where: { id: refId(cost.psa_project_job) }, fields: ['id', 'rate_card', 'hours_left', 'approved_hours'] });
  if (!job || !given(job.hours_left)) return { cost_left: null, cost_left_estimated: false };
  const left = num(job.hours_left);
  if (left === 0) return { cost_left: 0, cost_left_estimated: false };
  const approved = hoursOf(num(job.approved_hours));
  if (approved !== 0) {
    const known = num(cost.approved_without_cost) === 0;
    return { cost_left: known ? roundToCent((left * num(cost.known_approved_cost)) / approved) : null, cost_left_estimated: false };
  }
  const card = await api.object('psa_rate_card').findOne({ where: { id: refId(job.rate_card) }, fields: ['id', 'cost_rate'] });
  return given(card?.cost_rate) ? { cost_left: roundToCent(left * Number(card?.cost_rate)), cost_left_estimated: true } : { cost_left: null, cost_left_estimated: false };
}

const COST = ['id', 'psa_project_job', 'known_approved_cost', 'approved_without_cost', 'cost_left', 'cost_left_estimated'];

/** What `job_cost_left` does, each time the record of cost of a job is saved: also when its sums follow the hours. */
export async function keepCostLeft(ctx: HookContext): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const input = ctx.input as Doc | undefined;
  if (!api || !input) return;
  refuseSharedPayload(ctx);
  const previous = (ctx.previous ?? {}) as Doc;
  const jobId = refId(ctx.event === 'beforeInsert' ? input.psa_project_job : previous.psa_project_job);
  const job = await api.object('psa_project_job').findOne({ where: { id: jobId }, fields: ['id', 'psa_project'] });
  // The project before its records of cost, in the order that `time_entry_turn.hook.ts` names.
  if (job) await api.object('psa_project').find({ where: { id: refId(job.psa_project) }, fields: ['id'], lockRows: true });
  const stored = ctx.event === 'beforeInsert' ? {} : await api.object('psa_job_cost').findOne({ where: { id: previous.id }, fields: COST });
  const cost: Doc = { ...stored, psa_project_job: jobId };
  if (ctx.session?.isSystem) for (const key of ['known_approved_cost', 'approved_without_cost']) if (key in input) cost[key] = input[key];
  Object.assign(input, await costLeft(api, cost));
}

/** Saves the record of cost of a job again where its cost left is another one now. */
async function takeCostAnew(api: HookApi, job: string): Promise<void> {
  const cost = await api.object('psa_job_cost').findOne({ where: { psa_project_job: job }, fields: COST });
  if (!cost) return;
  const now = await costLeft(api, cost);
  const same = (cost.cost_left === null || cost.cost_left === undefined ? null : Number(cost.cost_left)) === now.cost_left && (cost.cost_left_estimated === true) === now.cost_left_estimated;
  if (!same) await api.object('psa_job_cost').update({ id: String(cost.id), ...now }, { where: { id: cost.id } });
}

/** What `project_job_cost_left` does: the cost left follows the hours left. */
export async function followHoursLeft(ctx: HookContext): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const id = refId(((ctx.previous ?? {}) as Doc).id);
  if (api && id) await takeCostAnew(api, id);
}

/** What `rate_card_cost_left` does: another usual cost holds for what is left of the jobs that have no approved hours yet. */
export async function followUsualCost(ctx: HookContext): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const id = refId(((ctx.previous ?? {}) as Doc).id);
  if (!api || !id || !('cost_rate' in ((ctx.input ?? {}) as Doc))) return;
  const jobs = (await api.object('psa_project_job').find({ where: { rate_card: id, hours_left: { $gt: 0 } }, fields: ['id', 'psa_project', 'approved_hours'] }))
    .filter((job) => num(job.approved_hours) === 0);
  // All projects first, the smaller id first, as everybody takes them.
  const projects = jobs.map((job) => refId(job.psa_project)).filter((one, i, all) => all.indexOf(one) === i).sort();
  for (const project of projects) await api.object('psa_project').find({ where: { id: project }, fields: ['id'], lockRows: true });
  for (const job of jobs) await takeCostAnew(api, String(job.id));
}

/** What `time_entry_job_cost` does: an hour points to the record of cost of its job, which sums it. */
export async function pointToJobCost(ctx: HookContext): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const input = (ctx.input ?? {}) as Doc;
  if (!api) return;
  const costOf = async (job: string): Promise<unknown> => (job ? (await api.object('psa_job_cost').findOne({ where: { psa_project_job: job }, fields: ['id'] }))?.id ?? null : null);
  if (ctx.event === 'afterRestore') {
    // The job may have been deleted and restored since, and has another record of cost then.
    const entry = { ...((ctx.previous ?? {}) as Doc), ...input, ...((ctx.result ?? {}) as Doc) };
    const cost = await costOf(refId(entry.psa_project_job));
    if (cost !== (refId(entry.job_cost) || null)) await api.object('psa_time_entry').update({ id: String(entry.id), job_cost: cost }, { where: { id: entry.id } });
    return;
  }
  // Only the app says where an hour counts, as it does for one that is restored.
  if (!ctx.session?.isSystem) delete input.job_cost;
  if ('psa_project_job' in input) input.job_cost = await costOf(refId(input.psa_project_job));
}
