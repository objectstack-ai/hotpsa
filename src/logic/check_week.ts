// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { todayIn } from './refs.js';
import { refusal } from './values.js';
import { makeWeeks } from './week_rows.js';
import type { HookApi } from '../objects/_hook-api.js';

interface Context {
  api: HookApi & { transaction: <T>(work: (tx: HookApi) => Promise<T>) => Promise<T> };
  timezone?: string;
  log: { info: (text: string, data?: unknown) => void; error: (text: string, data?: unknown) => void };
}

/**
 * Asks for the hours of the week before a Monday: everybody who is active and on an active project gets their row in
 * `psa_person_week`, once. What the row says, `person_week.hook.ts` works out, and `timesheet_reminder.flow.ts` tells whoever is missing.
 *
 * `asked`: the Monday for which an administrator starts it by hand. Without one it is the job that looks at the clock: it does its
 * work on Monday from 9 o'clock in the company's time zone, and nothing at any other time.
 *
 * A week in which every day is closed is not asked for, because nobody can enter its hours any more: the job passes it over, and the
 * action is refused. Which days of a week are still open, `timesheet_reminder.flow.ts` says.
 */
async function checkWeek(ctx: Context, asked: string): Promise<{ asked: number; left: number }> {
  const ref = (value: unknown): string => (typeof value === 'string' ? value : String((value as { id?: unknown } | null)?.id ?? ''));
  const unique = (ids: string[]): string[] => ids.filter((id, i, all) => id !== '' && all.indexOf(id) === i).sort();
  const clock = new Intl.DateTimeFormat('en-CA', {
    timeZone: ctx.timezone ?? 'UTC', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date());
  const part = (type: string): string => clock.find((one) => one.type === type)?.value ?? '';
  const monday = asked || `${part('year')}-${part('month')}-${part('day')}`;
  if (new Date(`${monday}T00:00:00Z`).getUTCDay() !== 1) return { asked: 0, left: 0 };
  const week = new Date(Date.parse(`${monday}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
  const sunday = new Date(Date.parse(`${monday}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const closedThrough = async (api: HookApi, lockRows: boolean): Promise<string> => {
    const [settings] = await api.object('psa_settings').find({ fields: ['id', 'closed_through'], top: 1, lockRows });
    return String(settings?.closed_through ?? '').slice(0, 10);
  };
  const started = Date.now();
  if (!asked) {
    const since9 = (Number(part('hour')) - 9) * 60 + Number(part('minute'));
    if (since9 < 0) return { asked: 0, left: 0 };
    // One run that asked everybody is enough: who joins a project later this Monday is not asked for last week. It began after 9 and ended after
    // the first person was asked. So neither a run that failed or broke off is one, nor one that was too early by the time zone set until then.
    const [first] = await ctx.api.object('psa_person_week').find({
      where: { week_start: week, checked_at: { $ne: null } }, fields: ['id', 'checked_at'], orderBy: [{ field: 'checked_at', order: 'asc' }], top: 1,
    });
    const [done] = !first ? [] : await ctx.api.object('sys_job_run').find({
      where: {
        job_name: 'psa_timesheet_reminder', status: 'success', completed_at: { $gte: new Date(String(first.checked_at)).toISOString() },
        started_at: { $gte: new Date(started - since9 * 60_000 - (started % 60_000)).toISOString() },
      },
      fields: ['id'],
      top: 1,
    });
    if (done) return { asked: 0, left: 0 };
  }

  let closed = await closedThrough(ctx.api, false);
  const over = (): { asked: number; left: number } => {
    if (asked) throw Object.assign(new Error(), { code: 'RECORD_LOCKED', params: { closed } });
    return { asked: count, left: 0 };
  };
  let count = 0;
  if (closed >= sunday) return over();

  const projects = await ctx.api.object('psa_project').find({ where: { status: 'active' }, fields: ['id'] });
  const staffed = projects.length === 0 ? [] : await ctx.api.object('psa_project_member').find({
    where: { psa_project: { $in: projects.map((one) => String(one.id)) } }, fields: ['id', 'person'],
  });
  const gone = (await ctx.api.object('psa_person').find({ where: { active: false }, fields: ['id', 'user'] })).map((one) => ref(one.user));
  const known = (await ctx.api.object('psa_person_week').find({ where: { week_start: week, checked_at: { $ne: null } }, fields: ['id', 'person'] })).map((one) => ref(one.person));
  const people = unique(staffed.map((one) => ref(one.person))).filter((id) => !gone.includes(id) && !known.includes(id));

  const failed: string[] = [];
  // One person at a time, so that nobody who books in this moment waits for all the others.
  let left = people.length;
  for (const person of people) {
    // Whoever pressed the button waits for the answer, and the platform gives an action 30 seconds.
    if (asked && Date.now() - started > 15_000) break;
    left -= 1;
    try {
      await ctx.api.transaction(async (tx) => {
        // The settings before the person, as a booking takes them: time is closed before this person is asked, or after.
        closed = await closedThrough(tx, true);
        if (closed >= sunday) return;
        await tx.object('sys_user').find({ where: { id: person }, fields: ['id'], lockRows: true });
        // First, since the week that is asked for would hide the ones that are missing before it.
        await makeWeeks(tx, person, todayIn(ctx.timezone));
        const [row] = await tx.object('psa_person_week').find({ where: { person, week_start: week }, fields: ['id', 'checked_at'] });
        if (row?.checked_at) return; // another server was faster
        const checked_at = new Date().toISOString();
        if (row) await tx.object('psa_person_week').update({ id: String(row.id), checked_at }, { where: { id: row.id } });
        else await tx.object('psa_person_week').insert({ person, week_start: week, checked_at });
        count += 1;
      });
    } catch (error) {
      failed.push(person);
      ctx.log.error('The week of a person could not be checked', { person, week, reason: String((error as Error)?.message ?? error) });
    }
    if (closed >= sunday) return over();
  }
  if (failed.length > 0) throw new Error(`The week from ${week} could not be checked for ${failed.length} of ${people.length} people. Those who are left are tried again by the next run.`);
  return { asked: count, left };
}

/** What the job `psa_timesheet_reminder` does, each time it looks at the clock. */
export async function checkWeekByClock(ctx: Context): Promise<{ asked: number; left: number }> {
  return checkWeek(ctx, '');
}

/** What the action `remind_for_week` does, for the Monday that an administrator names. */
export async function checkWeekByHand(input: { monday?: unknown }, ctx: Context): Promise<{ asked: number; left: number }> {
  const monday = String(input.monday ?? '').slice(0, 10);
  const at = Date.parse(`${monday}T00:00:00Z`);
  if (!Number.isFinite(at) || new Date(at).getUTCDay() !== 1 || monday > todayIn(ctx.timezone)) throw refusal('VALIDATION_FAILED');
  return checkWeek(ctx, monday);
}
