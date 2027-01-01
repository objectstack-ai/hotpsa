// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * Who is added to People is no longer marked as missing there, and who becomes inactive leaves the list *Not Submitted*:
 * `person_week.hook.ts` works it out. As the system, since nobody writes what such a row says.
 */
const personPeopleWeek: Hook = {
  name: 'person_people_week',
  object: 'psa_person',
  events: ['afterInsert', 'afterUpdate'],
  priority: 200,
  runAs: 'system',
  description: 'Keep the open weeks of a person in step with People.',
  handler: async (ctx: HookContext) => {
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const api = ctx.api as HookApi | undefined;
    const input = (ctx.input ?? {}) as Record<string, unknown>;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    if (!api || (ctx.event === 'afterUpdate' && (!('active' in input) || input.active === previous.active))) return;
    const person = refId(ctx.event === 'afterInsert' ? input.user : previous.user);
    if (!person) return;
    await api.object('sys_user').find({ where: { id: person }, fields: ['id'], lockRows: true });
    const rows = await api.object('psa_person_week').find({
      where: { person, $or: [{ missing_in_people: true }, { all_submitted: false, nothing_to_book: false }] },
      fields: ['id', 'all_submitted'],
    });
    for (const row of rows) await api.object('psa_person_week').update({ id: String(row.id), all_submitted: row.all_submitted }, { where: { id: row.id } });
  },
};

export default personPeopleWeek;
