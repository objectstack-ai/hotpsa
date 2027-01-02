// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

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

/** A change by the app itself that copies the state of the timesheet onto its hours (`timesheet_state.hook.ts`) or names their week (`weeks_follow.ts`), and touches nothing else of them. */
export const onlyState = (ctx: { session?: { isSystem?: boolean }; input?: unknown }): boolean => {
  const input = (ctx.input ?? {}) as Record<string, unknown>;
  const others = ['psa_timesheet', 'psa_project', 'psa_project_job', 'entry_date', 'owner_id', 'hours', 'not_billable', 'notes', 'cost_rate', 'bill_rate'];
  return ctx.session?.isSystem === true && ('timesheet_status' in input || 'psa_person_week' in input) && !others.some((key) => key in input);
};
