// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { HookApi } from '../objects/_hook-api.js';
import { refId } from './refs.js';
import { dayOf } from './values.js';

type Doc = Record<string, unknown>;

/** The days of a row, Monday first. */
export const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

export const plusDays = (from: string, days: number): string => new Date(Date.parse(`${from}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The Monday of the week of a day, and an empty text for what is no day. */
export function mondayOf(value: unknown): string {
  const day = dayOf(value);
  const at = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(at) ? plusDays(day, -((new Date(at).getUTCDay() + 6) % 7)) : '';
}

export const unique = (ids: string[]): string[] => [...new Set(ids)].filter((id) => id !== '').sort();

/** The day through which time is closed, or an empty text. */
export async function closedThrough(api: HookApi): Promise<string> {
  const [settings] = await api.object('psa_settings').find({ fields: ['id', 'closed_through'], top: 1 });
  return dayOf(settings?.closed_through);
}

/** What was wrong in a row: nobody but the app writes rows, so there is a difference only when something went past it. */
export interface Difference {
  week: string;
  job: string;
  fields: string[];
  /** False where nobody tells the rows: another name of a project or job, other hours a week, or a job that was closed or opened again. The next look takes these over. */
  wrong: boolean;
}

/**
 * The rows of a person's weeks in My Week, worked out from the entries, the timesheets and the staffing in this one place. ⛔ Nobody else writes a
 * row: whoever changes something that a row shows calls this.
 *
 * There is a row for each job with hours in the week, and for each job that the person holds on an open project. Of a job without hours it is
 * added to last week and later ones (or to any that is `made` now) unless every day of it is closed, and stays for as long as they hold the job.
 *
 * ⛔ The caller holds the user row of the person, which is the turn of their weeks. Only what differs is written, so a row that stays the same
 * gives no conflict to somebody who is typing in it. With `look` nothing is written, and nothing needs to be held.
 */
export async function workOutRows(api: HookApi, person: string, mondays: string[], today: string, how: { made?: boolean; look?: boolean } = {}): Promise<Difference[]> {
  const weeks = mondays.length === 0 ? [] : await api.object('psa_person_week').find({ where: { person, week_start: { $in: mondays } }, fields: ['id', 'week_start'] });
  if (weeks.length === 0) return [];
  const starts = weeks.map((one) => dayOf(one.week_start));
  const sheets = await api.object('psa_timesheet').find({
    where: { owner_id: person, period_start: { $in: starts } },
    fields: ['id', 'psa_project', 'period_start', 'status', 'sent_back_reason'],
  });
  const entries = sheets.length === 0 ? [] : await api.object('psa_time_entry').find({
    where: { psa_timesheet: { $in: sheets.map((one) => one.id) }, hours: { $gt: 0 }, psa_project_job: { $ne: null } },
    fields: ['id', 'psa_timesheet', 'psa_project_job', 'entry_date', 'hours'],
  });
  const staffed = unique((await api.object('psa_project_member').find({ where: { person }, fields: ['id', 'psa_project_job'] })).map((one) => refId(one.psa_project_job)));
  const jobIds = unique([...staffed, ...entries.map((one) => refId(one.psa_project_job))]);
  const jobs = jobIds.length === 0 ? [] : await api.object('psa_project_job').find({ where: { id: { $in: jobIds } }, fields: ['id', 'name', 'psa_project', 'active'] });
  const projectIds = unique(jobs.map((one) => refId(one.psa_project)));
  const projects = projectIds.length === 0 ? [] : await api.object('psa_project').find({ where: { id: { $in: projectIds } }, fields: ['id', 'name', 'status'] });
  const rows = await api.object('psa_week_row').find({
    where: { psa_person_week: { $in: weeks.map((one) => one.id) } },
    fields: ['id', 'psa_person_week', 'psa_project', 'psa_project_job', 'name', ...DAYS, 'total', 'status', 'reason', 'weekly_hours'],
  });
  const [known] = await api.object('psa_person').find({ where: { user: person }, fields: ['id', 'weekly_hours'], top: 1 });
  const reasons = await reasonsOf(api, sheets);
  const closed = await closedThrough(api);

  const isOpen = (job: Doc): boolean => {
    const project = projects.find((one) => one.id === refId(job.psa_project));
    return staffed.includes(String(job.id)) && job.active !== false && project !== undefined && project.status !== 'closed' && project.status !== 'cancelled';
  };
  const hours = (ofDay: Doc[]): number => ofDay.reduce((sum, one) => sum + Math.round(Number(one.hours) * 100), 0) / 100;
  const differences: Difference[] = [];
  const gone: Doc[] = [];
  const added: Doc[] = [];
  const changed: { where: Doc & { id: string }; data: Doc }[] = [];
  for (const week of weeks) {
    const monday = dayOf(week.week_start);
    const inReach = (how.made === true || monday >= plusDays(mondayOf(today), -7)) && closed < plusDays(monday, 6);
    const ofWeek = rows.filter((one) => refId(one.psa_person_week) === week.id);
    const says = (job: string, fields: string[], wrong: boolean): void => { differences.push({ week: monday, job, fields, wrong }); };
    for (const row of ofWeek) {
      if (jobs.some((one) => one.id === refId(row.psa_project_job))) continue;
      gone.push(row);
      says(refId(row.psa_project_job), ['row'], refId(row.psa_project_job) !== '');
    }
    for (const job of jobs) {
      const id = String(job.id);
      const row = ofWeek.find((one) => refId(one.psa_project_job) === id);
      const sheet = sheets.find((one) => dayOf(one.period_start) === monday && refId(one.psa_project) === refId(job.psa_project));
      const worked = sheet ? entries.filter((one) => refId(one.psa_timesheet) === sheet.id && refId(one.psa_project_job) === id) : [];
      if (worked.length === 0 && !(isOpen(job) && (row !== undefined || inReach))) {
        if (row) {
          gone.push(row);
          says(id, ['row'], Number(row.total ?? 0) !== 0 || DAYS.some((day) => row[day] !== null));
        }
        continue;
      }
      const project = projects.find((one) => one.id === refId(job.psa_project));
      const values: Doc = {
        name: `${String(project?.name ?? '')} · ${String(job.name ?? '')}`.slice(0, 255),
        psa_project: refId(job.psa_project),
        total: hours(worked),
        // Without a timesheet too: the first hours make one, and it is a draft.
        status: sheet?.status ?? 'draft',
        reason: (sheet && reasons[String(sheet.id)]) ?? null,
        weekly_hours: known?.weekly_hours == null ? null : Number(known.weekly_hours),
      };
      DAYS.forEach((day, i) => {
        const sum = hours(worked.filter((one) => dayOf(one.entry_date) === plusDays(monday, i)));
        values[day] = sum === 0 ? null : String(sum);
      });
      if (!row) {
        added.push({ psa_person_week: week.id, owner_id: person, week_start: monday, psa_project_job: id, ...values });
        says(id, ['row'], worked.length > 0);
        continue;
      }
      const now = (field: string): unknown => (field === 'total' ? Number(row.total ?? 0) : field === 'psa_project' ? refId(row.psa_project) : field === 'weekly_hours' && row[field] != null ? Number(row[field]) : row[field] ?? null);
      const fields = Object.keys(values).filter((field) => now(field) !== values[field]);
      if (fields.length === 0) continue;
      changed.push({ where: { id: String(row.id) }, data: Object.fromEntries(fields.map((field) => [field, values[field]])) });
      says(id, fields, fields.some((field) => !['name', 'weekly_hours'].includes(field)));
    }
  }
  if (how.look) return differences;

  for (const row of gone) await api.object('psa_week_row').delete({ where: { id: row.id } });
  if (changed.length > 0) await api.object('psa_week_row').updateEach(changed.sort((a, b) => (a.where.id < b.where.id ? -1 : 1)));
  for (const row of added) await api.object('psa_week_row').insert(row);
  return differences;
}

/** Why a timesheet came back, by its id: the reason of Send Back, or what the approver wrote who rejected it. */
async function reasonsOf(api: HookApi, sheets: Doc[]): Promise<Record<string, string>> {
  const reasons: Record<string, string> = {};
  for (const one of sheets) if (one.status === 'draft' && one.sent_back_reason) reasons[String(one.id)] = String(one.sent_back_reason);
  const rejected = sheets.filter((one) => one.status === 'rejected').map((one) => String(one.id));
  if (rejected.length === 0) return reasons;
  const decisions = await api.object('sys_approval_action').find({
    where: { object_name: 'psa_timesheet', record_id: { $in: rejected }, action: 'reject' },
    fields: ['id', 'record_id', 'comment', 'created_at'],
    orderBy: [{ field: 'created_at', order: 'asc' }],
  });
  for (const one of decisions) if (one.comment) reasons[String(one.record_id)] = String(one.comment).slice(0, 1000);
  return reasons;
}

/**
 * Makes the weeks of a person that are missing: last week, this week and the next, and every week since their latest one, but for weeks in which
 * every day is closed. Who is inactive gets none. `ahead`: only those three, for somebody who comes back after a long time. `fresh`: a week that the
 * person has just made by hand, and that so far hides the ones missing before it.
 *
 * The rows of a new week are worked out when it is saved (`person_week_rows.hook.ts`). ⛔ The caller holds the user row of the person, so that of
 * two who call this at once the second finds the weeks of the first. It answers the Mondays of the weeks that it made.
 */
export async function makeWeeks(api: HookApi, person: string, today: string, { ahead = false, fresh = '' } = {}): Promise<string[]> {
  const last = plusDays(mondayOf(today), -7);
  const near = [last, plusDays(last, 7), plusDays(last, 14)];
  const there = (await api.object('psa_person_week').find({ where: { person, week_start: { $gte: last } }, fields: ['id', 'week_start'] })).map((one) => dayOf(one.week_start));
  const missing = near.filter((monday) => !there.includes(monday));
  const gap = !ahead && (missing.includes(last) || fresh === last);
  if (missing.length === 0 && !gap) return [];
  if (gap) {
    const [latest] = await api.object('psa_person_week').find({
      where: { person, week_start: { $lt: last } }, fields: ['id', 'week_start'], orderBy: [{ field: 'week_start', order: 'desc' }], top: 1,
    });
    if (latest) for (let monday = plusDays(dayOf(latest.week_start), 7); monday < last; monday = plusDays(monday, 7)) missing.push(monday);
  }
  const closed = await closedThrough(api);
  const open = missing.filter((monday) => plusDays(monday, 6) > closed).sort();
  if (open.length === 0) return [];
  const [known] = await api.object('psa_person').find({ where: { user: person }, fields: ['id', 'active'], top: 1 });
  if (known?.active === false) return [];
  for (const week_start of open) await api.object('psa_person_week').insert({ person, week_start });
  return open;
}

/** Holds the user row of a person, the turn of their weeks. ⛔ After staffing rows, timesheets, projects and the settings (`person_week.hook.ts`). */
export async function holdPeople(api: HookApi, people: string[]): Promise<void> {
  if (people.length > 0) await api.object('sys_user').find({ where: { id: { $in: people } }, fields: ['id'], lockRows: true });
}
