// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { BatchHookContext, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../objects/_hook-api.js';
import { roundToCent } from './money.js';
import { dayOf, isAdministrator, idOf, refusal } from './values.js';

/** What the hooks of `expense.hook.ts` do. */

type Values = Record<string, unknown>;
type Row = Values | undefined;

/** What the person says of an expense. From its submission on, and on a closed day, it stays as it is. */
const SAID: Record<string, (value: unknown) => unknown> = {
  name: (value) => value ?? null,
  psa_project: idOf,
  expense_date: dayOf,
  amount: (value) => (value === null || value === undefined ? null : Number(value)),
  is_rebilled: (value) => value === true || value === 1,
};
const OVER = ['closed', 'cancelled'];

const personOf = (ctx: { user?: { id?: string }; session?: { isSystem?: boolean } }): string => (ctx.session?.isSystem ? '' : ctx.user?.id ?? '');

/** Holds projects until the change is saved, the smaller id first. */
async function holdProjects(api: HookApi, ids: string[]): Promise<Map<string, Values>> {
  const held = new Map<string, Values>();
  for (const id of [...new Set(ids)].filter((one) => one !== '').sort()) {
    const [project] = await api.object('psa_project').find({ where: { id }, fields: ['id', 'name', 'status', 'project_manager'], lockRows: true });
    if (project) held.set(id, project);
  }
  return held;
}

/** Holds the day through which time is closed until the change is saved, and refuses the days up to it. */
async function refuseClosedDays(api: HookApi, days: string[]): Promise<void> {
  const [settings] = await api.object('psa_settings').find({ fields: ['id', 'closed_through'], top: 1, lockRows: true });
  const closed = dayOf(settings?.closed_through);
  const [day] = days.filter((one) => one !== '' && one <= closed).sort();
  if (day) throw refusal('RECORD_LOCKED', { reason: 'closed_day', params: { closed, day } });
}

/** Whoever manages the project now is asked. With nobody, or when it is their own, the flow asks the project directors. */
function submitted(input: Values, owner: string, project: Row): void {
  const manager = idOf(project?.project_manager);
  input.approver = manager !== owner && manager !== '' ? manager : null;
  input.sent_back_reason = null;
}

function refuseOver(project: Row, reason: 'takes_no_new' | 'no_submit'): void {
  if (OVER.includes(String(project?.status))) throw refusal('RECORD_LOCKED', { reason, params: { project: String(project?.name ?? 'This project') } });
}

/** `expense_project`, as the caller: an expense is entered on a project that its person reaches. */
export async function reachProject(ctx: HookContext): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const input = (ctx.input ?? {}) as Values;
  const id = idOf(input.psa_project);
  if (!api || !personOf(ctx) || id === '' || id === idOf((ctx.previous as Row)?.psa_project)) return;
  if (!(await api.object('psa_project').findOne({ where: { id }, fields: ['id'] }))) throw refusal('FORBIDDEN', { reason: 'project' });
}

/** `expense_new`: all expenses of one save or import together. */
export async function newExpenses(ctx: BatchHookContext<'psa_expense', 'beforeInsert'>): Promise<void> {
  const api = ctx.api as unknown as HookApi | undefined;
  if (!api) return;
  const person = personOf(ctx as never);
  const inputs = ctx.records.map(({ input }) => input as Values);
  for (const input of inputs) {
    const owner = idOf(input.owner_id);
    if (person && owner !== '' && owner !== person) throw refusal('FORBIDDEN', { reason: 'theirs' });
    if (person) input.owner_id = person;
    if (typeof input.amount === 'number') input.amount = roundToCent(input.amount);
    input.approver = null;
    input.sent_back_reason = null;
  }
  // Only a submission holds its project, so that a change of its manager comes before it or after it. A long import of drafts keeps nobody waiting.
  const held = await holdProjects(api, inputs.filter((input) => input.status === 'submitted').map((input) => idOf(input.psa_project)));
  const others = [...new Set(inputs.map((input) => idOf(input.psa_project)))].filter((id) => id !== '' && !held.has(id));
  if (others.length > 0) for (const one of await api.object('psa_project').find({ where: { id: { $in: others } }, fields: ['id', 'name', 'status'] })) held.set(String(one.id), one);
  for (const input of inputs) {
    const project = held.get(idOf(input.psa_project));
    if (person) refuseOver(project, 'takes_no_new');
    if (input.status === 'submitted') submitted(input, idOf(input.owner_id), project);
  }
}

/** `expense_new_closed_day`: once they are stored, so that an import keeps the others waiting for its last step alone. */
export async function newExpensesOnOpenDays(ctx: BatchHookContext<'psa_expense', 'afterInsert'>): Promise<void> {
  const api = ctx.api as unknown as HookApi | undefined;
  if (api) await refuseClosedDays(api, ctx.records.map(({ result }) => dayOf((result as Values).expense_date)));
}

/** `expense_restored_closed_day`. */
export async function restoredExpense(ctx: HookContext): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const row = { ...(ctx.previous ?? {}), ...((ctx.result as object | null) ?? {}) } as Values;
  if (!api) return;
  await holdProjects(api, [idOf(row.psa_project)]);
  await refuseClosedDays(api, [dayOf(row.expense_date)]);
}

/** `expense_turn`: one change or deletion of an expense at a time. */
export async function changeExpense(ctx: HookContext): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const input = (ctx.input ?? {}) as Values;
  const previous = (ctx.previous ?? {}) as Values;
  if (!api || !previous.id) return;
  const person = personOf(ctx);
  const removes = ctx.event === 'beforeDelete';
  const [held] = await api.object('psa_expense').find({ where: { id: previous.id }, fields: ['id', 'owner_id', 'status', ...Object.keys(SAID)], lockRows: true });
  const same = (key: string): boolean => SAID[key](held?.[key]) === SAID[key](previous[key]);
  if (!held || held.status !== previous.status || !Object.keys(SAID).every(same)) throw refusal('CONCURRENT_UPDATE');

  if (!removes && typeof input.amount === 'number') input.amount = roundToCent(input.amount);
  const changes = Object.keys(SAID).some((key) => key in input && SAID[key](input[key]) !== SAID[key](held[key]));
  const status = 'status' in input ? input.status : held.status;
  const moves = !removes && status !== held.status;
  const owner = idOf(held.owner_id);
  const waitsOrDone = held.status === 'submitted' || held.status === 'approved';

  // Also not by the platform or an administrator.
  if (removes && waitsOrDone) throw refusal('RECORD_LOCKED', { reason: held.status === 'approved' ? 'kept_approved' : 'kept_submitted' });
  if (person) {
    if ('owner_id' in input && idOf(input.owner_id) !== owner) throw refusal('FORBIDDEN', { reason: 'stays' });
    // An administrator gives back one that no approval is waiting for. While one is, the platform keeps the record locked.
    const givesBack = held.status === 'submitted' && status === 'rejected' && !changes && !removes
      && isAdministrator((ctx.session?.positions ?? []) as string[]);
    if (person !== owner && !givesBack) throw refusal('FORBIDDEN');
    if (moves && !givesBack && (status === 'approved' || status === 'rejected')) throw refusal('FORBIDDEN', { reason: 'decided' });
    if (moves && held.status === 'approved') throw refusal('RECORD_LOCKED', { reason: 'approved' });
    if (moves && held.status === 'submitted' && !givesBack) throw refusal('RECORD_LOCKED', { reason: 'waiting' });
    if (changes && waitsOrDone) throw refusal('RECORD_LOCKED', { reason: held.status === 'approved' ? 'approved' : 'waiting' });
  }

  const submits = moves && status === 'submitted';
  if (!removes && !changes && !submits) {
    if (moves && status === 'draft') input.approver = null;
    return;
  }
  const from = idOf(held.psa_project);
  const to = 'psa_project' in input ? idOf(input.psa_project) : from;
  const projects = await holdProjects(api, [from, to]);
  if (person && to !== from) refuseOver(projects.get(to), 'takes_no_new');
  if (person && submits) refuseOver(projects.get(to), 'no_submit');
  if (submits) submitted(input, owner, projects.get(to));
  if (changes || removes) await refuseClosedDays(api, [dayOf(held.expense_date), 'expense_date' in input ? dayOf(input.expense_date) : '']);
}
