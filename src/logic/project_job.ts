// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../objects/_hook-api.js';
import { refId, todayIn } from './refs.js';

type Context = HookContext & { timezone?: string };
type Doc = Record<string, unknown>;

/** Two jobs of a project have two names. The project is held, so that nobody adds one of this name in the same moment. */
async function refuseSameName(api: HookApi, project: string, name: unknown, self: unknown): Promise<void> {
  const same = await api.object('psa_project_job').find({ where: { psa_project: project, name }, fields: ['id'], top: 2 });
  if (same.some((one) => one.id !== self)) throw Object.assign(new Error(), { code: 'DUPLICATE_VALUE', params: { job: name } });
}

/** What `project_job_terms` of `project_job.hook.ts` does. */
export async function keepJobTerms(ctx: Context): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const input = ctx.input as Doc | undefined;
  if (!api || !input) return;
  const previous = (ctx.previous ?? {}) as Doc;
  const inserting = ctx.event === 'beforeInsert';
  if (ctx.event === 'beforeRestore') {
    await api.object('psa_project').find({ where: { id: refId(input.psa_project) }, fields: ['id'], lockRows: true });
    await refuseSameName(api, refId(input.psa_project), input.name, input.id);
    return;
  }
  if ('is_billable' in input) input.is_billable = input.is_billable !== false;
  if ('original_budget_hours' in input) {
    // The project is being confirmed: `project_terms.hook.ts` writes it, and holds the project.
    if (!inserting && ctx.session?.isSystem) return;
    delete input.original_budget_hours;
  }
  const fixed = (key: string): boolean => key in input && refId(input[key]) !== refId(previous[key]);
  if (!inserting && (fixed('rate_card') || fixed('psa_project'))) throw Object.assign(new Error(), { code: 'VALIDATION_FAILED' });
  const project = refId(inserting ? input.psa_project : previous.psa_project);
  const card = refId(inserting ? input.rate_card : previous.rate_card);
  if (!project || !card) return; // the platform says which one is missing

  // One after the other: whoever confirms the project holds it too.
  const [held] = await api.object('psa_project').find({ where: { id: project }, fields: ['id', 'confirmed_on'], lockRows: true });
  const blank = (value: unknown): boolean => value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
  const asked = (key: string): boolean => (inserting ? blank(input[key]) : key in input && blank(input[key]));
  if (inserting || asked('name') || asked('bill_rate')) {
    const usual = await api.object('psa_rate_card').findOne({ where: { id: card }, fields: ['id', 'name', 'bill_rate', 'active'] });
    if (inserting && usual?.active === false && !ctx.session?.isSystem) throw Object.assign(new Error(), { code: 'VALIDATION_FAILED', reason: 'inactive' });
    if (asked('name')) input.name = usual?.name ?? null;
    if (asked('bill_rate')) input.bill_rate = usual?.bill_rate ?? null;
  }
  if ('name' in input && typeof input.name === 'string') {
    input.name = input.name.trim();
    await refuseSameName(api, project, input.name, previous.id);
  }
  if (!blank(input.budget_hours) && String(held?.confirmed_on ?? '').slice(0, 10) === todayIn(ctx.timezone)) {
    const stored = inserting ? null : await api.object('psa_project_job').findOne({ where: { id: previous.id }, fields: ['id', 'original_budget_hours'] });
    if (blank(stored?.original_budget_hours)) input.original_budget_hours = input.budget_hours;
  }
}

/** What `project_job_follow` of `project_job.hook.ts` does. */
export async function followJob(ctx: Context): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const input = (ctx.input ?? {}) as Doc;
  if (!api) return;
  if (ctx.event === 'afterInsert' || ctx.event === 'afterRestore') {
    const job = { ...((ctx.previous ?? {}) as Doc), ...input, ...((ctx.result ?? {}) as Doc) };
    // One that comes back together with its project brings its record along. One that was deleted alone gets a new one, with the usual cost of now.
    if (ctx.event === 'afterRestore' && await api.object('psa_job_cost').findOne({ where: { psa_project_job: job.id }, fields: ['id'] })) return;
    const cost = await api.object('psa_project_cost').findOne({ where: { psa_project: refId(job.psa_project) }, fields: ['id'] });
    const card = await api.object('psa_rate_card').findOne({ where: { id: refId(job.rate_card) }, fields: ['id', 'cost_rate'] });
    await api.object('psa_job_cost').insert({ project_cost: cost?.id, psa_project_job: job.id, name: job.name, budget_cost_rate: card?.cost_rate ?? null });
    return;
  }
  const previous = (ctx.previous ?? {}) as Doc;
  const id = refId(previous.id);
  if ('name' in input) {
    const cost = await api.object('psa_job_cost').findOne({ where: { psa_project_job: id }, fields: ['id'] });
    if (cost) await api.object('psa_job_cost').update({ id: String(cost.id), name: input.name }, { where: { id: cost.id } });
  }
}

/** What `project_job_deleted` of `project_job.hook.ts` does. Nobody is put on the job in that moment: the platform holds a record that another one is about to name. */
export async function clearJob(ctx: Context): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const previous = (ctx.previous ?? {}) as Doc;
  const id = refId(previous.id);
  if (!api || !id) return;
  // The amount of the project follows, and everybody holds the project before its jobs.
  const project = refId(previous.psa_project);
  if (project) await api.object('psa_project').find({ where: { id: project }, fields: ['id'], lockRows: true });
  const cost = await api.object('psa_job_cost').findOne({ where: { psa_project_job: id }, fields: ['id'] });
  if (cost) await api.object('psa_job_cost').delete({ where: { id: cost.id } });
}

/** What `job_cost_place` of `project_job.hook.ts` does. */
export async function keepJobCostPlace(ctx: Context): Promise<void> {
  const input = (ctx.input ?? {}) as Doc;
  const previous = (ctx.previous ?? {}) as Doc;
  if ('project_cost' in input && refId(input.project_cost) !== refId(previous.project_cost)) throw Object.assign(new Error(), { code: 'VALIDATION_FAILED' });
}
