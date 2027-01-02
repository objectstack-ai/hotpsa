// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { HookApi } from '../objects/_hook-api.js';
import { todayIn } from './refs.js';
import { dayOf, refusal } from './values.js';
import { holdPeople, makeWeeks, mondayOf, plusDays, workOutRows } from './week_rows.js';
import { nameHours } from './weeks_follow.js';

interface Context {
  api: HookApi & { transaction: <T>(work: (tx: HookApi) => Promise<T>) => Promise<T> };
  user: { id: string };
  timezone?: string;
}

/**
 * What `my_week` does, for whoever calls it and nobody else: makes the weeks that they are missing, works out the rows of this one again, and answers
 * it. So My Week is right when it is opened, also where no job has ever run.
 *
 * ⛔ A script of an action writes as the system. It takes the person from the session, and never from what it was sent.
 */
export async function openMyWeek(_input: unknown, ctx: Context): Promise<{ id: string; week_start: string; made: number }> {
  const person = ctx.user.id;
  const today = todayIn(ctx.timezone);
  const week_start = mondayOf(today);
  const answer = await ctx.api.transaction(async (tx) => {
    await holdPeople(tx, [person]);
    const made = await makeWeeks(tx, person, today);
    if (!made.includes(week_start)) await workOutRows(tx, person, [week_start], today);
    const [week] = await tx.object('psa_person_week').find({ where: { person, week_start }, fields: ['id'], top: 1 });
    if (week) return { id: String(week.id), week_start, made: made.length };
    const [known] = await tx.object('psa_person').find({ where: { user: person }, fields: ['id', 'active'], top: 1 });
    throw known?.active === false ? refusal('FORBIDDEN') : refusal('RECORD_LOCKED');
  });
  // Hours from before the app had My Week, where no night comes. ⛔ In turns of their own, after the one of the person: whoever changes an entry holds it before the user row.
  const near = await ctx.api.object('psa_person_week').find({ where: { person, week_start: { $in: [plusDays(week_start, -7), week_start] } }, fields: ['id', 'week_start'] });
  for (const one of near) await nameHours(ctx.api, person, dayOf(one.week_start), String(one.id));
  return answer;
}
