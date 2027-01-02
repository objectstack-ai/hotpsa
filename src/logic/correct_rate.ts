// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { dayOf, idOf, refusal } from './values.js';

type Row = Record<string, unknown>;
interface Api {
  object(name: string): {
    find(query: { where?: Row; fields?: string[]; orderBy?: { field: string; order: 'asc' | 'desc' }[]; limit?: number; lockRows?: boolean }): Promise<Row[]>;
    aggregate(query: { where: Row; groupBy?: string[]; aggregations: { function: 'sum' | 'count'; field?: string; alias: string }[] }): Promise<Row[]>;
    insert(values: Row): Promise<Row>;
    update(values: Row): Promise<unknown>;
    updateEach(list: { where: { id: string }; data: Row }[]): Promise<unknown>;
  };
  transaction<T>(work: () => Promise<T>): Promise<T>;
}
interface ActionContext {
  api: Api;
  recordId: string;
  user: { id: string };
  session?: { positions?: string[] };
}

/** The platform ends an action after 30 seconds. So no new step begins after these, and each is short: about 35 ms for a time entry. */
const TIME = 18_000;
const ENTRIES_OF_A_STEP = 25;
/** Up to so many days are named one by one, and more by month. */
const DAYS_NAMED = 31;
const OPEN = ['draft', 'rejected'];

const hundredths = (value: unknown): number => Math.round(Number(value ?? 0) * 100);

/** A price as it was typed, or nothing when it is none. */
function priceOf(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const price = Number(value);
  return Number.isFinite(price) && price >= 0 && Math.abs(price * 100 - Math.round(price * 100)) < 1e-6 ? Math.round(price * 100) / 100 : null;
}

/** A day that there is: 31 February reads as one of March, and is none. */
function isDay(text: string): boolean {
  const at = /^\d{4}-\d{2}-\d{2}$/.test(text) && !text.startsWith('0000') ? Date.parse(`${text}T00:00:00Z`) : NaN;
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === text;
}

/** `2026-03-02 (8), 2026-03-04 (7.5)`, or by month when there are many. */
function inWords(days: { day: string; hours: number }[]): string {
  const sums = new Map<string, number>();
  for (const { day, hours } of days) {
    const key = days.length > DAYS_NAMED ? day.slice(0, 7) : day;
    sums.set(key, (sums.get(key) ?? 0) + hours);
  }
  const list = [...sums].map(([key, hours]) => `${key} (${hours / 100})`).join(', ');
  return days.length > DAYS_NAMED ? `${days[0].day} – ${days[days.length - 1].day}, ${list}` : list;
}

/**
 * What `correct_rate.action.ts` does. First the price of the job, then the hours, one timesheet at a time and at most 25 time entries in one step, so
 * that nobody waits long for it. Each step is saved by itself together with what `psa_rate_change` says of it, and the sums of the job follow in the same
 * moment. What is left when the time is up keeps its price, and the answer says how many hours that is.
 *
 * ⛔ It holds timesheets, then the project, in the order that `time_entry_turn.hook.ts` names. An hour changes no day here, so the settings are left alone.
 *
 * Whoever books in the same moment holds their timesheet before they read the price of the job, or the project when their week has no timesheet yet.
 * So once the job has the right price, each open timesheet of the project is held and looked at, also one without such hours: what was booked at the
 * price of before is there by then. A timesheet that was submitted in the meantime keeps its prices.
 */
export async function correctRate(input: Row, ctx: ActionContext): Promise<Row> {
  const started = Date.now();
  const { api } = ctx;
  const before = priceOf(input.rate_before);
  const after = priceOf(input.rate_after);
  if (before === null || after === null) throw refusal('VALIDATION_FAILED');
  if (before === after) throw refusal('VALIDATION_FAILED', { reason: 'same' });
  const from = dayOf(input.from_day);
  const given = input.from_day !== null && input.from_day !== undefined && input.from_day !== '';
  if (given && !isDay(from)) throw refusal('VALIDATION_FAILED', { reason: 'day' });
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (reason === '') throw refusal('VALIDATION_FAILED', { reason: 'reason' });
  if (reason.length > 1000) throw refusal('VALIDATION_FAILED', { reason: 'long' });

  const wrong: Row = { psa_project_job: ctx.recordId, bill_rate: before, timesheet_status: { $in: OPEN }, ...(from && { entry_date: { $gte: from } }) };
  const openDays = async (): Promise<{ day: string; hours: number }[]> =>
    (await api.object('psa_time_entry').aggregate({ where: wrong, groupBy: ['entry_date'], aggregations: [{ function: 'sum', field: 'hours', alias: 'sum' }] }))
      .map((row) => ({ day: dayOf(row.entry_date), hours: hundredths(row.sum) }))
      .sort((a, b) => (a.day < b.day ? -1 : 1));
  const total = (days: { hours: number }[]): number => days.reduce((sum, one) => sum + one.hours, 0);

  const [{ psa_project }] = await api.object('psa_project_job').find({ where: { id: ctx.recordId }, fields: ['id', 'psa_project'] });
  const project = idOf(psa_project);
  const change = await api.transaction(async () => {
    const [held] = await api.object('psa_project').find({ where: { id: project }, fields: ['id', 'project_manager'], lockRows: true });
    if (idOf(held?.project_manager) !== ctx.user.id && !(ctx.session?.positions ?? []).includes('psa_delivery_lead')) throw refusal('FORBIDDEN');
    const [job] = await api.object('psa_project_job').find({ where: { id: ctx.recordId }, fields: ['id', 'name', 'bill_rate'], lockRows: true });
    const jobToo = priceOf(job.bill_rate) === before;
    const days = await openDays();
    const hours = total(days);
    if (days.length === 0 && !jobToo) throw refusal('VALIDATION_FAILED', { reason: 'nothing' });
    const typed = input.hours === null || input.hours === undefined || input.hours === '' ? null : hundredths(input.hours);
    if (typed !== hours) {
      if (days.length === 0) throw refusal('HOURS_TO_CONFIRM', { reason: 'job_alone' });
      throw refusal('HOURS_TO_CONFIRM', { ...(typed !== null && { reason: 'another' }), params: { hours: String(hours / 100), days: inWords(days) } });
    }
    if (jobToo) await api.object('psa_project_job').update({ id: job.id, bill_rate: after });
    return api.object('psa_rate_change').insert({
      psa_project: project, psa_project_job: job.id, name: job.name, rate_before: before, rate_after: after, from_day: from || null, reason,
      changed_by: ctx.user.id, entries: 0, hours: 0,
    });
  });

  const sheets = await api.object('psa_timesheet').find({ where: { psa_project: project, status: { $in: OPEN } }, fields: ['id'], orderBy: [{ field: 'period_start', order: 'asc' }] });
  let entries = 0;
  let hours = 0;
  for (const { id } of sheets) {
    let more = true;
    while (more && Date.now() - started < TIME) {
      const done = await api.transaction(async () => {
        const [sheet] = await api.object('psa_timesheet').find({ where: { id }, fields: ['id', 'status'], lockRows: true });
        if (!sheet || !OPEN.includes(String(sheet.status))) return [];
        const rows = await api.object('psa_time_entry').find({ where: { ...wrong, psa_timesheet: id }, fields: ['id', 'hours'], limit: ENTRIES_OF_A_STEP });
        if (rows.length === 0) return rows;
        // ⛔ Each with its own amount: an update of many at once would give all of them that of the last.
        await api.object('psa_time_entry').updateEach(rows.map((row) => ({ where: { id: String(row.id) }, data: { bill_rate: after } })));
        await api.object('psa_rate_change').update({
          id: change.id, entries: entries + rows.length, hours: (hours + rows.reduce((sum, row) => sum + hundredths(row.hours), 0)) / 100,
        });
        return rows;
      });
      entries += done.length;
      hours += done.reduce((sum, row) => sum + hundredths(row.hours), 0);
      more = done.length === ENTRIES_OF_A_STEP;
    }
  }
  const left = total(await openDays());
  return { outcome: left > 0 ? 'partly' : 'done', entries, hours: hours / 100, left: left / 100 };
}
