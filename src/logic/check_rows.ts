// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { HookApi } from '../objects/_hook-api.js';
import { refId, todayIn } from './refs.js';
import { dayOf } from './values.js';
import { dropIfEmpty, nameHours } from './weeks_follow.js';
import { holdPeople, makeWeeks, plusDays, mondayOf, unique, workOutRows, type Difference } from './week_rows.js';

interface Context {
  api: HookApi & { transaction: <T>(work: (tx: HookApi) => Promise<T>) => Promise<T> };
  timezone?: string;
  log: { info: (text: string, data?: unknown) => void; warn: (text: string, data?: unknown) => void; error: (text: string, data?: unknown) => void };
}

/** So many weeks of a person are read at once. */
const WEEKS = 26;

/**
 * What `psa_week_rows_check` does: makes the next weeks of everybody who is active, and compares every row of My Week with the entries.
 *
 * It looks without holding anything, so that nobody who books waits for it. Only where it finds a difference it takes the turn of that person, works the
 * weeks out again, and notes what was wrong: a row follows each change at once, so a wrong one was written past the app.
 */
export async function checkRows(ctx: Context): Promise<{ people: number; made: number; righted: number }> {
  const today = todayIn(ctx.timezone);
  const next = plusDays(mondayOf(today), 7);
  // Who is inactive gets no more weeks, and the rows of theirs are compared too. Nobody has hours who is not in People.
  const known = await ctx.api.object('psa_person').find({ where: { user: { $ne: null } }, fields: ['id', 'user', 'active'] });
  const active = known.filter((one) => one.active !== false).map((one) => refId(one.user));
  const people = unique(known.map((one) => refId(one.user)));
  const near = [plusDays(next, -14), plusDays(next, -7), next];
  let made = 0;
  let righted = 0;
  const failed: string[] = [];
  const turnOf = async <T>(person: string, work: (tx: HookApi) => Promise<T>): Promise<T> => {
    const once = (): Promise<T> => ctx.api.transaction(async (tx) => {
      await holdPeople(tx, [person]);
      return work(tx);
    });
    // Somebody who saves that row in this moment holds it first, and the database stops one of the two.
    return once().catch((error) => {
      if ((error as { code?: string })?.code !== 'LOCK_CONFLICT') throw error;
      return once();
    });
  };
  // `timesheet_emptied` deletes them right after the save that emptied them. Here go those that it missed, because the server stopped in that moment.
  const empty = await ctx.api.object('psa_timesheet').find({
    where: { $and: [{ $or: [{ total_hours: 0 }, { total_hours: null }] }, { $or: [{ status: 'rejected' }, { status: 'draft', sent_back_reason: { $ne: null } }] }] }, fields: ['id'],
  });
  for (const { id } of empty) await dropIfEmpty(ctx.api, String(id)).catch((error) => ctx.log.error('A timesheet without hours could not be deleted', { timesheet: id, reason: String((error as Error)?.message ?? error) }));
  for (const person of people) {
    try {
      const weeks = await ctx.api.object('psa_person_week').find({ where: { person }, fields: ['id', 'week_start'] });
      const theirs = weeks.map((one) => dayOf(one.week_start)).sort();
      // Hours from before My Week do not name their week yet.
      const unnamed = await ctx.api.object('psa_time_entry').find({ where: { owner_id: person, psa_person_week: null, hours: { $gt: 0 }, psa_project_job: { $ne: null } }, fields: ['id', 'entry_date'] });
      for (const monday of unique(unnamed.map((one) => mondayOf(one.entry_date)))) {
        const week = weeks.find((one) => dayOf(one.week_start) === monday);
        if (week) await nameHours(ctx.api, person, monday, String(week.id));
      }
      if (active.includes(person) && near.some((one) => !theirs.includes(one))) made += (await turnOf(person, (tx) => makeWeeks(tx, person, today))).length;
      for (let from = 0; from < theirs.length; from += WEEKS) {
        const some = theirs.slice(from, from + WEEKS);
        const seen = await workOutRows(ctx.api, person, some, today, { look: true });
        if (seen.length === 0) continue;
        const found: Difference[] = await turnOf(person, (tx) => workOutRows(tx, person, unique(seen.map((one) => one.week)), today));
        const wrong = found.filter((one) => one.wrong);
        righted += wrong.length;
        for (const one of wrong) ctx.log.warn('A row of My Week did not match the time entries, and was put right', { person, week: one.week, job: one.job, fields: one.fields.join(', ') });
      }
    } catch (error) {
      failed.push(person);
      ctx.log.error('The weeks of a person could not be checked', { person, reason: String((error as Error)?.message ?? error) });
    }
  }
  if (failed.length > 0) throw new Error(`The rows of My Week could not be checked for ${failed.length} of ${people.length} people. The next night tries them again.`);
  return { people: people.length, made, righted };
}
