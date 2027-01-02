// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../objects/_hook-api.js';
import { refId, todayIn } from './refs.js';

type Context = HookContext & { timezone?: string };
type Doc = Record<string, unknown>;

/** What is kept as it was agreed at the start, and where (rule 33 of `docs/phases/02/design.md`). */
const KEPT: [string, string][] = [['planned_revenue', 'original_contract_value'], ['billing_cap', 'original_billing_cap']];
const isConfirmed = (status: unknown): boolean => typeof status === 'string' && !['', 'draft', 'cancelled'].includes(status);

/** What `project_terms` of `project_terms.hook.ts` does. */
export async function keepProjectTerms(ctx: Context): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const input = ctx.input as Doc | undefined;
  if (!api || !input) return;
  // Nobody writes these, whatever was sent.
  for (const field of ['confirmed_on', ...KEPT.map(([, kept]) => kept)]) delete input[field];
  const today = todayIn(ctx.timezone);

  if (ctx.event === 'beforeInsert') {
    if (!isConfirmed(input.status)) return;
    input.confirmed_on = today;
    for (const [current, kept] of KEPT) input[kept] = input[current] ?? null;
    return;
  }

  const previous = (ctx.previous ?? {}) as Doc;
  const id = refId(previous.id);
  if (!['status', ...KEPT.map(([current]) => current)].some((key) => key in input)) return;
  const [held] = await api.object('psa_project').find({
    where: { id },
    fields: ['id', 'status', 'confirmed_on', ...KEPT.flat()],
    lockRows: true,
  });
  if (!held) return;
  const first = !held.confirmed_on && held.status === 'draft' && isConfirmed(input.status);
  if (first) input.confirmed_on = today;
  else if (String(held.confirmed_on ?? '').slice(0, 10) !== today) return;
  for (const [current, kept] of KEPT) {
    const value = current in input ? input[current] : held[current];
    if ((held[kept] ?? null) === null && (value ?? null) !== null) input[kept] = value;
  }
}

/** What `project_terms_follow` of `project_terms.hook.ts` does. The project is held since the hook above. */
export async function followProjectTerms(ctx: Context): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const input = (ctx.input ?? {}) as Doc;
  const id = refId(((ctx.previous ?? {}) as Doc).id);
  if (!api || !id || !('confirmed_on' in input)) return;
  const jobs = await api.object('psa_project_job').find({ where: { psa_project: id }, fields: ['id', 'budget_hours', 'original_budget_hours'] });
  const planned = jobs.filter((job) => (job.budget_hours ?? null) !== null && (job.original_budget_hours ?? null) === null);
  if (planned.length === 0) return;
  await api.object('psa_project_job').updateEach(planned.map((job) => ({ where: { id: String(job.id) }, data: { original_budget_hours: job.budget_hours } })));
}
