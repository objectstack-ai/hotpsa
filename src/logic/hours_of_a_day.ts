// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { BatchHookContext, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../objects/_hook-api.js';

/** What `time_entry_hours_of_a_day_new` does. */
export async function keepNewHoursOfADay(ctx: BatchHookContext<'psa_time_entry', 'afterInsert'>): Promise<void> {
  await keepHoursOfADay(ctx, ctx.records.map(({ result }) => result as Record<string, unknown>));
}

/** What `time_entry_hours_of_a_day` does. Notes and the like change no day. */
export async function keepSameHoursOfADay(ctx: HookContext): Promise<void> {
  const input = (ctx.input ?? {}) as Record<string, unknown>;
  if (ctx.event === 'afterUpdate' && !['hours', 'entry_date', 'owner_id'].some((key) => key in input)) return;
  await keepHoursOfADay(ctx, [{ ...(ctx.previous ?? {}), ...input, ...((ctx.result as object | null) ?? {}) }]);
}

/** Judges entries that are new, changed or restored. They are stored already, and refused all together. */
async function keepHoursOfADay(
  ctx: { api?: unknown; user?: { id?: string }; timezone?: string },
  entries: Record<string, unknown>[],
): Promise<void> {
  const MOST = 24;
  const DAY_MS = 86_400_000;
  const api = ctx.api as HookApi | undefined;
  const text = (value: unknown): string => (typeof value === 'string' ? value : '');
  const dayOf = (one: Record<string, unknown>): string => text(one.entry_date).slice(0, 10);
  /** In hundredths, as hours are kept, so that adding them up is exact. */
  const hundredths = (one: Record<string, unknown>): number => Math.round(Number(one.hours ?? 0) * 100);
  const unique = (values: string[]): string[] => [...new Set(values)].filter((one) => one !== '').sort();

  // A correction takes hours away, and is not limited.
  const given = entries.filter((one) => hundredths(one) > 0);
  const days = unique(given.map(dayOf));
  if (!api || days.length === 0) return;

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: ctx.timezone ?? 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const at = Date.parse(`${today}T00:00:00Z`);
  const sunday = new Date(at + ((7 - new Date(at).getUTCDay()) % 7) * DAY_MS).toISOString().slice(0, 10);
  const late = days.find((day) => day > sunday);
  if (late) throw Object.assign(new Error(), { code: 'VALIDATION_FAILED', reason: 'after_this_week', params: { day: late, sunday } });

  const people = unique(given.map((one) => text(one.owner_id)));
  if (people.length === 0) return;
  // The turn of the person: whoever saves hours of theirs in this moment, on any project, comes before this or after it. Today the
  // row of the settings, which `time_entry_closed_day.hook.ts` holds already, does the same for the whole company. This rule does not count on it.
  await api.object('sys_user').find({ where: { id: { $in: people } }, fields: ['id'], lockRows: true });
  const all = await api.object('psa_time_entry').find({
    where: { owner_id: { $in: people }, entry_date: { $in: days }, hours: { $gt: 0 } },
    fields: ['id', 'owner_id', 'entry_date', 'hours'],
  });
  const these = new Set(given.map((one) => text(one.id)));
  const sum = (rows: Record<string, unknown>[]): number => rows.reduce((total, one) => total + hundredths(one), 0) / 100;
  for (const day of days) {
    for (const person of people) {
      const ofDay = all.filter((one) => one.owner_id === person && dayOf(one) === day);
      const total = sum(ofDay);
      if (total <= MOST || !ofDay.some((one) => these.has(text(one.id)))) continue;
      // What somebody booked elsewhere is told to nobody but them.
      if (person !== ctx.user?.id) throw Object.assign(new Error(), { code: 'VALIDATION_FAILED', reason: 'of_somebody_else', params: { day } });
      const booked = sum(ofDay.filter((one) => !these.has(text(one.id))));
      throw Object.assign(new Error(), { code: 'VALIDATION_FAILED', params: { day, booked: String(booked), total: String(total) } });
    }
  }
}
