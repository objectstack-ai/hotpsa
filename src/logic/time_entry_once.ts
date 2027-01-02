// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { BatchHookContext, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../objects/_hook-api.js';
import { refId } from './refs.js';
import { dayOf, refusal } from './values.js';

type Doc = Record<string, unknown>;

/** What no two entries share, and nothing for those that may. ⛔ #19: a correction gets none. */
const keyOf = (entry: Doc): string | null => {
  const parts = [refId(entry.owner_id), refId(entry.psa_project_job), dayOf(entry.entry_date)];
  return parts.includes('') || Number(entry.hours) <= 0 ? null : parts.join(':');
};

/** What `time_entry_once_new` does: all entries of one save or import together, so each is compared with the others too. */
export async function keepNewOnce(ctx: BatchHookContext<'psa_time_entry', 'beforeInsert'>): Promise<void> {
  const api = ctx.api as unknown as HookApi;
  const seen = new Set<string>();
  for (const { input } of ctx.records as unknown as { input: Doc }[]) {
    const key = keyOf(input);
    input.once_key = key;
    if (key !== null && seen.has(key)) throw refusal('DUPLICATE_VALUE', { reason: 'twice', params: { day: dayOf(input.entry_date), job: await jobName(api, input) } });
    if (key !== null) seen.add(key);
  }
  await refuseTaken(api, ctx.records.map(({ input }) => input as unknown as Doc), ctx.user?.id);
}

/** What `time_entry_once` does: an entry that moves to another day, job, project or person, or comes back. */
export async function keepSameOnce(ctx: HookContext): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const input = (ctx.input ?? {}) as Doc;
  const previous = (ctx.previous ?? {}) as Doc;
  if (!api || (ctx.event === 'beforeUpdate' && !['owner_id', 'psa_project_job', 'entry_date', 'hours'].some((field) => field in input))) return;
  const entry = { ...previous, ...input };
  const key = keyOf(entry);
  // Hours from before `time_entry_once` have no key. Saved as they are, they keep none.
  const same = key === keyOf(previous);
  if (ctx.event === 'beforeUpdate') {
    if (same && Number(entry.hours) === Number(previous.hours)) return;
    if (key === (previous.once_key ?? null)) return;
    input.once_key = key;
  }
  await refuseTaken(api, [entry], ctx.user?.id, ctx.event === 'beforeRestore' ? 'restored' : same ? 'stood_twice' : undefined);
}

/** Looks in the entries themselves and not by the key, so that it finds those of before the key too. */
async function refuseTaken(api: HookApi, entries: Doc[], user: string | undefined, how?: 'restored' | 'stood_twice'): Promise<void> {
  const wanted = entries.filter((one) => keyOf(one) !== null);
  if (wanted.length === 0) return;
  const all = (field: string, read: (value: unknown) => string): string[] => [...new Set(wanted.map((one) => read(one[field])))];
  const there = await api.object('psa_time_entry').find({
    where: { owner_id: { $in: all('owner_id', refId) }, psa_project_job: { $in: all('psa_project_job', refId) }, entry_date: { $in: all('entry_date', dayOf) }, hours: { $gt: 0 } },
    fields: ['id', 'owner_id', 'psa_project_job', 'entry_date', 'hours'],
  });
  for (const entry of wanted) {
    const taken = there.find((one) => one.id !== entry.id && keyOf(one) === keyOf(entry));
    if (!taken) continue;
    const [settings] = await api.object('psa_settings').find({ fields: ['id', 'closed_through'], top: 1 });
    const closed = dayOf(settings?.closed_through);
    if (dayOf(entry.entry_date) <= closed) throw refusal('RECORD_LOCKED', { reason: 'closed', params: { closed, day: dayOf(entry.entry_date) } });
    const params = { day: dayOf(entry.entry_date), job: await jobName(api, entry), hours: String(taken.hours) };
    // ⛔ A restore that is refused with another code answers without its sentence (objectstack#48178).
    if (how === 'restored') throw refusal('RECORD_LOCKED', { params });
    if (how) throw refusal('DUPLICATE_VALUE', { reason: how, params });
    throw refusal('DUPLICATE_VALUE', refId(entry.owner_id) === user ? { params } : { reason: 'of_somebody_else', params });
  }
}

async function jobName(api: HookApi, entry: Doc): Promise<string> {
  const job = await api.object('psa_project_job').findOne({ where: { id: refId(entry.psa_project_job) }, fields: ['id', 'name'] });
  return String(job?.name ?? '');
}
