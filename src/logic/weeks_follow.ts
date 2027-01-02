// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { BatchHookContext, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../objects/_hook-api.js';
import { refId, todayIn } from './refs.js';
import { weeksOf } from './time_entry_once.js';
import { dayOf } from './values.js';
import { holdPeople, makeWeeks, mondayOf, plusDays, unique, workOutRows } from './week_rows.js';

/*
 * What changes the weeks of somebody: their hours, their timesheets, the jobs that they are on, and People. Each of these works the weeks out
 * again through `week_rows.ts` and `person_week.hook.ts`, as the system. Such a write makes no entries (`week_row.ts`), so nothing runs in a circle.
 */
type Doc = Record<string, unknown>;
type Ctx = { api?: unknown; timezone?: string };
export type Transaction = { transaction: <T>(work: (tx: HookApi) => Promise<T>) => Promise<T> };
const mergedOf = (ctx: HookContext): Doc => ({ ...(ctx.previous ?? {}), ...((ctx.input ?? {}) as Doc), ...((ctx.result as object | null) ?? {}) });

/** The state of the weeks that are there is worked out again by `person_week.hook.ts` when they are saved. */
async function workOutWeeks(api: HookApi, person: string, mondays: string[], today: string, made: string[] = []): Promise<void> {
  const weeks = await api.object('psa_person_week').find({ where: { person, week_start: { $in: mondays.filter((one) => !made.includes(one)) } }, fields: ['id', 'all_submitted'] });
  for (const week of weeks) await api.object('psa_person_week').update({ id: String(week.id), all_submitted: week.all_submitted }, { where: { id: week.id } });
  await workOutRows(api, person, mondays.filter((one) => !made.includes(one)), today);
}

/** ⛔ `projects`: in the order that `person_week.hook.ts` names. The totals take them right after this anyway, but for a restore, which they follow on their own. */
async function hoursChanged(ctx: Ctx, entries: Doc[], { projects, booked, gone }: { projects: boolean; booked: boolean; gone: boolean }): Promise<void> {
  const api = ctx.api as HookApi;
  const sheetIds = unique(entries.map((one) => refId(one.psa_timesheet)));
  if (sheetIds.length === 0) return;
  const sheets = await api.object('psa_timesheet').find({ where: { id: { $in: sheetIds } }, fields: ['id', 'owner_id', 'psa_project'] });
  const people = unique([...sheets, ...entries].map((one) => refId(one.owner_id)));
  if (people.length === 0) return;
  if (projects) for (const id of unique(sheets.map((one) => refId(one.psa_project)))) await api.object('psa_project').find({ where: { id }, fields: ['id'], lockRows: true });
  await holdPeople(api, people);
  const followed = gone ? await dropEmpty(api, sheetIds) : [];
  const today = todayIn(ctx.timezone);
  for (const person of people) {
    const mondays = unique(entries.filter((one) => [refId(one.owner_id), refId(sheets.find((sheet) => sheet.id === refId(one.psa_timesheet))?.owner_id)].includes(person)).map((one) => mondayOf(one.entry_date)));
    // Only their own weeks, whoever books: the weeks of other people would take their turns too.
    const made = booked ? await makeWeeks(api, person, today) : [];
    if (booked) {
      const there = (await api.object('psa_person_week').find({ where: { person, week_start: { $in: mondays } }, fields: ['id', 'week_start'] })).map((one) => dayOf(one.week_start));
      for (const week_start of mondays.filter((one) => !there.includes(one))) {
        await api.object('psa_person_week').insert({ person, week_start });
        made.push(week_start);
      }
    }
    await workOutWeeks(api, person, mondays.filter((monday) => !followed.includes(`${person} ${monday}`)), today, made);
  }
  // The week of hours far back is made only now, so they name it only now. Each takes as long as a change by hand: an import leaves that to the night.
  // Of a change, `entries` holds the hours as they were and then as they are: the last counts. ⛔ Only what this save wrote: to take another entry after the user row is out of turn.
  const without = booked ? [...new Map(entries.map((one) => [one.id, one])).values()].filter((one) => one.id && !refId(one.psa_person_week)) : [];
  if (without.length === 0 || without.length > 25) return;
  const weekIn = await weeksOf(api, without);
  for (const entry of without) {
    const week = weekIn(entry);
    if (week) await api.object('psa_time_entry').update({ id: String(entry.id), psa_person_week: week }, { where: { id: entry.id } });
  }
}

/**
 * A timesheet goes with its last entry, deleted or moved away. What it was for, an empty one would only ask an approver. `timesheet_week` follows
 * its deletion, and has worked out the weeks that are answered here.
 *
 * ⛔ One that was rejected or sent back does not go at once. My Week saves a batch of rows, and one row may empty it before another fills it: then it
 * would be lost with the reason that the person is just following. So it is saved again as it is, and `timesheet_emptied` looks once all is stored.
 */
async function dropEmpty(api: HookApi, sheetIds: string[]): Promise<string[]> {
  const followed: string[] = [];
  for (const id of sheetIds) {
    const [left] = await api.object('psa_time_entry').find({ where: { psa_timesheet: id }, fields: ['id'], top: 1 });
    if (left) continue;
    const [sheet] = await api.object('psa_timesheet').find({ where: { id, status: { $in: ['draft', 'rejected'] } }, fields: ['id', 'owner_id', 'period_start', 'status', 'sent_back_reason'] });
    if (!sheet) continue;
    if (sheet.status === 'rejected' || sheet.sent_back_reason) {
      await api.object('psa_timesheet').update({ id, status: sheet.status }, { where: { id } });
      continue;
    }
    await api.object('psa_timesheet').delete({ where: { id } });
    followed.push(`${refId(sheet.owner_id)} ${dayOf(sheet.period_start)}`);
  }
  return followed;
}

/** What `timesheet_emptied` does, once everything is stored. */
export async function dropLeftEmpty(ctx: HookContext): Promise<void> {
  const input = (ctx.input ?? {}) as Doc;
  const previous = (ctx.previous ?? {}) as Doc;
  // Only what `dropEmpty` saved again. A timesheet that comes back from the recycle bin is empty too, until its hours follow.
  if (!ctx.api || !ctx.session?.isSystem || !('status' in input) || input.status !== previous.status) return;
  await dropIfEmpty(ctx.api as unknown as Transaction, String(previous.id));
}

/** Deletes a rejected timesheet, or one that was sent back, if it is still without hours when it is held. */
export async function dropIfEmpty(api: Transaction, id: string): Promise<void> {
  await api.transaction(async (tx) => {
    // ⛔ Held before it is looked at: hours that are booked on it in this moment would be deleted with it.
    const [sheet] = await tx.object('psa_timesheet').find({ where: { id, status: { $in: ['draft', 'rejected'] } }, fields: ['id', 'status', 'sent_back_reason'], lockRows: true });
    if (!sheet || (sheet.status === 'draft' && !sheet.sent_back_reason)) return;
    const [left] = await tx.object('psa_time_entry').find({ where: { psa_timesheet: id }, fields: ['id'], top: 1 });
    if (!left) await tx.object('psa_timesheet').delete({ where: { id } });
  });
}

/** Names the week of the hours in it that do not do so yet, by which My Week finds its notes: what was booked before the week was there. */
export async function nameHours(api: Transaction, person: string, monday: string, week: string): Promise<void> {
  const where = { owner_id: person, psa_person_week: null, entry_date: { $gte: monday, $lte: plusDays(monday, 6) }, hours: { $gt: 0 }, psa_project_job: { $ne: null } };
  await api.transaction(async (tx) => {
    const found = await tx.object('psa_time_entry').find({ where, fields: ['id', 'psa_timesheet'] });
    if (found.length === 0) return;
    // ⛔ Timesheets before their entries, as everybody takes them. Hours that left the week meanwhile no longer match.
    for (const id of unique(found.map((one) => refId(one.psa_timesheet)))) await tx.object('psa_timesheet').find({ where: { id }, fields: ['id'], lockRows: true });
    await tx.object('psa_time_entry').update({ psa_person_week: week }, { where, multi: true });
  });
}

/** What `time_entry_week_new` does, for all entries of one save or import together. */
export async function followNewHours(ctx: BatchHookContext<'psa_time_entry', 'afterInsert'>): Promise<void> {
  await hoursChanged(ctx, ctx.records.map(({ result }) => result as Doc), { projects: true, booked: true, gone: false });
}

/** What `time_entry_week` does. ⛔ A change of a price, a cost, a note or the copy of the state shows in no week, so it holds nothing here. */
export async function followSameHours(ctx: HookContext): Promise<void> {
  const input = (ctx.input ?? {}) as Doc;
  const before = (ctx.previous ?? {}) as Doc;
  const same = (key: string): boolean => !(key in input) || (key === 'entry_date' ? dayOf(input[key]) === dayOf(before[key]) : key === 'hours' ? Number(input[key]) === Number(before[key]) : refId(input[key]) === refId(before[key]));
  if (ctx.event === 'afterUpdate' && ['hours', 'entry_date', 'psa_timesheet', 'psa_project_job', 'owner_id'].every(same)) return;
  // `timesheet_week` follows when the whole timesheet is deleted.
  if (ctx.referentialCascadeDelete) return;
  const states = ctx.event === 'afterRestore' ? [mergedOf(ctx)] : ctx.event === 'afterDelete' ? [(ctx.previous ?? {}) as Doc] : [(ctx.previous ?? {}) as Doc, mergedOf(ctx)];
  await hoursChanged(ctx, states, { projects: ctx.event !== 'afterRestore', booked: ctx.event !== 'afterDelete', gone: ctx.event !== 'afterRestore' });
}

/** What `timesheet_week` does. */
export async function followTimesheet(ctx: HookContext): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const input = (ctx.input ?? {}) as Doc;
  const previous = (ctx.previous ?? {}) as Doc;
  if (!api) return;
  if (ctx.event === 'afterUpdate') {
    const moved = ['owner_id', 'psa_project'].some((key) => key in input && refId(input[key]) !== refId(previous[key]));
    if (!moved && !('status' in input && input.status !== previous.status)) return;
  }
  const states = ctx.event === 'afterDelete' ? [previous] : [previous, mergedOf(ctx)];
  const people = unique(states.map((one) => refId(one.owner_id)));
  const mondays = unique(states.map((one) => dayOf(one.period_start)));
  if (people.length === 0 || mondays.length === 0) return;
  // ⛔ In the order that `person_week.hook.ts` names. The totals follow a restore on their own, so it takes no project. Its hours come back after
  // it and take the settings, so those are held here already.
  if (ctx.event === 'afterRestore') await api.object('psa_settings').find({ fields: ['id'], top: 1, lockRows: true });
  else for (const id of unique(states.map((one) => refId(one.psa_project)))) await api.object('psa_project').find({ where: { id }, fields: ['id'], lockRows: true });
  await holdPeople(api, people);
  for (const person of people) await workOutWeeks(api, person, mondays, todayIn((ctx as Ctx).timezone));
}

/** What `person_week_rows` does: a week that is new has its rows at once, whoever made it. */
export async function rowsOfNewWeek(ctx: HookContext): Promise<void> {
  const week = mergedOf(ctx);
  const api = ctx.api as HookApi | undefined;
  const person = refId(week.person);
  if (!api || !person) return;
  const today = todayIn((ctx as Ctx).timezone);
  await workOutRows(api, person, [dayOf(week.week_start)], today, { made: true });
  // Somebody made it by hand, for Nothing to Book. The weeks missing before it come now: later nothing would show that they are.
  if (!ctx.session?.isSystem) await makeWeeks(api, person, today, { fresh: dayOf(week.week_start) });
}

/** What `project_member_week` does: who is put on a job, or taken off one, finds it in last week, this week and the next. */
export async function followStaffing(ctx: HookContext): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const input = (ctx.input ?? {}) as Doc;
  const previous = (ctx.previous ?? {}) as Doc;
  if (!api) return;
  if (ctx.event === 'afterUpdate' && !['person', 'psa_project_job'].some((key) => key in input && refId(input[key]) !== refId(previous[key]))) return;
  const states = ctx.event === 'afterDelete' ? [previous] : [previous, mergedOf(ctx)];
  const people = unique(states.filter((one) => refId(one.psa_project_job) !== '').map((one) => refId(one.person)));
  if (people.length === 0) return;
  // `project_staffing_turn` holds the staffing row and the project by now.
  await holdPeople(api, people);
  const today = todayIn((ctx as Ctx).timezone);
  for (const person of people) {
    const made = ctx.event === 'afterDelete' ? [] : await makeWeeks(api, person, today);
    const weeks = await api.object('psa_person_week').find({ where: { person, week_start: { $gte: plusDays(mondayOf(today), -7) } }, fields: ['id', 'week_start'] });
    // Of the job that they are off, the empty rows of older weeks go too, also when it was deleted and its rows name none any more.
    const left = refId(previous.person) === person ? refId(previous.psa_project_job) : '';
    const old = left === '' ? [] : await api.object('psa_week_row').find({ where: { owner_id: person, $or: [{ psa_project_job: left }, { psa_project_job: null }] }, fields: ['id', 'week_start'] });
    await workOutRows(api, person, unique([...weeks, ...old].map((one) => dayOf(one.week_start))).filter((one) => !made.includes(one)), today);
  }
}

/** What `person_people_week` does: who is in People is no longer marked as missing there, and has the weeks that are near. */
export async function followPeople(ctx: HookContext): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const input = (ctx.input ?? {}) as Doc;
  const previous = (ctx.previous ?? {}) as Doc;
  if (!api || (ctx.event === 'afterUpdate' && (!('active' in input) || input.active === previous.active))) return;
  const now = mergedOf(ctx);
  const person = refId(now.user);
  if (!person) return;
  await holdPeople(api, [person]);
  const rows = await api.object('psa_person_week').find({
    where: { person, $or: [{ missing_in_people: true }, { all_submitted: false, nothing_to_book: false }] },
    fields: ['id', 'all_submitted'],
  });
  for (const row of rows) await api.object('psa_person_week').update({ id: String(row.id), all_submitted: row.all_submitted }, { where: { id: row.id } });
  if (now.active !== false) await makeWeeks(api, person, todayIn((ctx as Ctx).timezone), { ahead: true });
}
