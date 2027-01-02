// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { HookApi } from '../objects/_hook-api.js';
import { todayIn } from './refs.js';
import { refusal } from './values.js';
import { holdPeople, makeWeeks, mondayOf, workOutRows } from './week_rows.js';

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
  return ctx.api.transaction(async (tx) => {
    await holdPeople(tx, [person]);
    const made = await makeWeeks(tx, person, today);
    if (!made.includes(week_start)) await workOutRows(tx, person, [week_start], today);
    const [week] = await tx.object('psa_person_week').find({ where: { person, week_start }, fields: ['id'], top: 1 });
    if (week) return { id: String(week.id), week_start, made: made.length };
    const [known] = await tx.object('psa_person').find({ where: { user: person }, fields: ['id', 'active'], top: 1 });
    throw known?.active === false ? refusal('FORBIDDEN') : refusal('RECORD_LOCKED');
  });
}
