// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { HookApi } from '../objects/_hook-api.js';

/** The id of a reference, which a hook sees as the id or as the record itself. Empty when there is none. */
export function refId(value: unknown): string {
  if (typeof value === 'string') return value;
  const id = value && typeof value === 'object' ? (value as Record<string, unknown>).id : undefined;
  return typeof id === 'string' ? id : '';
}

/** Today in the time zone of the company, as `2027-01-31`. */
export function todayIn(timeZone: string | undefined): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timeZone ?? 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/**
 * Holds every timesheet of a project, the smaller id first, and then the project, until the change is saved. ⛔ In the order that
 * `time_entry_turn.hook.ts` names. Whoever changes an hour holds its timesheet, and whoever starts a timesheet the project: so no hour
 * is saved by what held before, while the hours of the project are brought in step.
 */
export async function holdHoursOf(api: HookApi, project: string): Promise<void> {
  const sheets = await api.object('psa_timesheet').find({ where: { psa_project: project }, fields: ['id'] });
  for (const id of sheets.map((one) => String(one.id)).sort()) await api.object('psa_timesheet').find({ where: { id }, fields: ['id'], lockRows: true });
  await api.object('psa_project').find({ where: { id: project }, fields: ['id'], lockRows: true });
}

/** Whether the billing type of a project lets its hours be billed. One that says nothing does not. */
export const isBilled = (billingType: unknown): boolean => typeof billingType === 'string' && billingType !== '' && billingType !== 'non_billable';

/** A change by the app itself that brings *Billable* of hours in step and touches nothing else of them. `readonly` keeps everybody else from it. */
export const onlyBillable = (ctx: { session?: { isSystem?: boolean }; input?: unknown }): boolean => {
  const input = (ctx.input ?? {}) as Record<string, unknown>;
  const others = ['psa_timesheet', 'psa_project', 'psa_project_job', 'entry_date', 'owner_id', 'hours', 'not_billable', 'notes', 'cost_rate', 'bill_rate'];
  return ctx.session?.isSystem === true && 'is_billable' in input && !others.some((key) => key in input);
};

/** Brings *Billable* of the hours on these jobs in step with the project, the job and the hours themselves. Touches only those that change. */
export async function bringBillableInStep(api: HookApi, billingType: unknown, jobs: Record<string, unknown>[]): Promise<void> {
  const billable = jobs.filter((job) => isBilled(billingType) && job.is_billable !== false).map((job) => String(job.id));
  const not = jobs.map((job) => String(job.id)).filter((id) => !billable.includes(id));
  const entries = api.object('psa_time_entry');
  if (billable.length > 0) await entries.update({ is_billable: true }, { where: { psa_project_job: { $in: billable }, is_billable: false, not_billable: false }, multi: true });
  if (not.length > 0) await entries.update({ is_billable: false }, { where: { psa_project_job: { $in: not }, is_billable: true }, multi: true });
}
