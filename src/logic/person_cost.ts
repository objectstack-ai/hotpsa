// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { HookApi } from '../objects/_hook-api.js';
import { refId } from './refs.js';

/** Where the cost of an hour comes from: the person, the usual cost of the job, or nowhere. */
export type CostSource = 'person' | 'usual' | 'none';

const given = (value: unknown): value is string | number => value !== null && value !== undefined && value !== '';

/**
 * What an hour costs (rule 2 of `docs/phases/02/design.md`): what the person costs on the day on which it was worked, otherwise the usual cost of the job.
 * Without either there is none. ⛔ That is not zero, and a cost of zero is one.
 */
export async function costOfAnHour(api: HookApi, user: string, day: string, job: Record<string, unknown> | null): Promise<{ rate: number | null; source: CostSource }> {
  const person = user && day ? await api.object('psa_person').findOne({ where: { user }, fields: ['id'] }) : null;
  if (person) {
    const [own] = await api.object('psa_person_cost').find({
      where: { person: person.id, valid_from: { $lte: day } },
      fields: ['id', 'cost_rate'],
      orderBy: [{ field: 'valid_from', order: 'desc' }],
      top: 1,
    });
    if (given(own?.cost_rate)) return { rate: Number(own.cost_rate), source: 'person' };
  }
  const card = job ? await api.object('psa_rate_card').findOne({ where: { id: refId(job.rate_card) }, fields: ['id', 'cost_rate'] }) : null;
  return given(card?.cost_rate) ? { rate: Number(card.cost_rate), source: 'usual' } : { rate: null, source: 'none' };
}
