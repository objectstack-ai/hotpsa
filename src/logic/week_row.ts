// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../objects/_hook-api.js';
import { refId } from './refs.js';
import { dayOf, refusal } from './values.js';
import { DAYS, holdPeople, plusDays, unique } from './week_rows.js';

type Doc = Record<string, unknown>;
const text = (value: unknown): string => (value === null || value === undefined ? '' : String(value).trim());

/** Hours as somebody types them, `1.5`, `1,5` or `1:30`, in hours. Nothing typed, and zero, are 0. Null for what cannot be read, or is no time of a day. */
export function readHours(typed: string): number | null {
  if (typed === '') return 0;
  const clock = /^(\d{1,2}):([0-5]\d)$/.exec(typed);
  const decimal = /^(\d{0,2})(?:[.,](\d{1,2}))?$/.exec(typed);
  const hours = clock ? Math.round((Number(clock[1]) + Number(clock[2]) / 60) * 100) / 100 : decimal ? Number(`${decimal[1] || 0}.${decimal[2] ?? 0}`) : NaN;
  return hours === 0 || (hours >= 0.25 && hours <= 24) ? hours : null;
}

/** What `week_row_typed` does. */
export async function readTypedDays(ctx: HookContext): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const input = ctx.input as Doc | undefined;
  const previous = (ctx.previous ?? {}) as Doc;
  if (!api || !input || ctx.session?.isSystem) return;
  const person = refId(previous.owner_id);
  const monday = dayOf(previous.week_start);
  // Of each day that came, whether it is another one than the person was shown.
  for (const day of DAYS) {
    if (!(day in input)) continue;
    const hours = readHours(text(input[day]));
    if (hours === null) throw refusal('VALIDATION_FAILED', { params: { typed: text(input[day]).slice(0, 20), day: plusDays(monday, DAYS.indexOf(day)) } });
    input[day] = hours === 0 ? null : String(hours);
    if (text(input[day]) === text(previous[day])) delete input[day];
  }
  if (!DAYS.some((day) => day in input)) return;

  // ⛔ A save of My Week is one batch of rows, and each comes here on its own. So the first one holds what all rows of the week can need, in the order
  // that `time_entry_turn.hook.ts` names, and those after it wait for nothing. Two people who save at once follow one another and never stand crosswise.
  const rows = await api.object('psa_week_row').find({ where: { psa_person_week: refId(previous.psa_person_week) }, fields: ['id', 'psa_project', 'status'] });
  let status = previous.status;
  const projects = unique(rows.filter((one) => one.status === 'draft' || one.status === 'rejected').map((one) => refId(one.psa_project)));
  const sheets = async (): Promise<Doc[]> => api.object('psa_timesheet').find({ where: { owner_id: person, period_start: monday, psa_project: { $in: projects } }, fields: ['id', 'psa_project'] });
  let found = await sheets();
  const starting = projects.filter((id) => !found.some((one) => refId(one.psa_project) === id));
  if (starting.length > 0) {
    const staffing = await api.object('psa_project_member').find({ where: { psa_project: { $in: starting }, person }, fields: ['id'] });
    for (const id of unique(staffing.map((one) => String(one.id)))) await api.object('psa_project_member').find({ where: { id }, fields: ['id'], lockRows: true });
    found = await sheets();
  }
  for (const id of unique(found.map((one) => String(one.id)))) {
    const [held] = await api.object('psa_timesheet').find({ where: { id }, fields: ['id', 'psa_project', 'status'], lockRows: true });
    if (refId(held?.psa_project) === refId(previous.psa_project)) status = held.status;
  }
  // The entries refuse this too, and then the platform answers for its approval, in words that name no way out.
  if (status === 'submitted' || status === 'approved') throw refusal('RECORD_LOCKED', { reason: String(status) });
  for (const id of projects) await api.object('psa_project').find({ where: { id }, fields: ['id'], lockRows: true });
  await api.object('psa_settings').find({ fields: ['id'], top: 1, lockRows: true });
  await holdPeople(api, [person]);
}

/** What `week_row_entries` does. */
export async function writeEntries(ctx: HookContext): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const input = (ctx.input ?? {}) as Doc;
  const row = (ctx.previous ?? {}) as Doc;
  const typed = DAYS.filter((day) => day in input);
  if (!api || typed.length === 0 || ctx.session?.isSystem) return;
  const monday = dayOf(row.week_start);
  const job = refId(row.psa_project_job);
  const dateOf = (day: string): string => plusDays(monday, DAYS.indexOf(day));
  const entries = await api.object('psa_time_entry').find({
    where: { owner_id: refId(row.owner_id), psa_project_job: job, entry_date: { $in: typed.map(dateOf) }, hours: { $gt: 0 } },
    fields: ['id', 'entry_date', 'hours'],
  });
  const added: Doc[] = [];
  const changed: { where: Doc & { id: string }; data: Doc }[] = [];
  const gone: string[] = [];
  for (const day of typed) {
    const hours = Number(input[day] ?? 0);
    const [entry, another] = entries.filter((one) => dayOf(one.entry_date) === dateOf(day));
    // Only entries from before `time_entry_once` stand twice. Which of them is to change, and what becomes of their notes, the person says.
    if (another) throw refusal('VALIDATION_FAILED', { params: { day: dateOf(day) } });
    if (!entry && hours > 0) added.push({ psa_project: refId(row.psa_project), psa_project_job: job, entry_date: dateOf(day), hours });
    else if (entry && hours === 0) gone.push(String(entry.id));
    else if (entry && Number(entry.hours) !== hours) changed.push({ where: { id: String(entry.id) }, data: { hours } });
  }
  // What goes comes last: a timesheet goes with its last entry, and is not made again for the next one.
  if (added.length > 0) await api.object('psa_time_entry').insert(added);
  if (changed.length > 0) await api.object('psa_time_entry').updateEach(changed);
  for (const id of gone) await api.object('psa_time_entry').delete({ where: { id } });
}
