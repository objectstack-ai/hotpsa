// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/** The name of a person is that of their user: whoever may not read the user still reads who it is. */
const personName: Hook = {
  name: 'person_name',
  object: 'psa_person',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 100,
  description: "Copy the user's name onto the person.",
  handler: async (ctx: HookContext) => {
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const api = ctx.api as HookApi | undefined;
    const input = ctx.input as Record<string, unknown> | undefined;
    if (!api || !input) return;
    // Several people changed in one write share one payload, so there no one's name can be written.
    if (ctx.event === 'beforeUpdate' && ctx.dispatch?.mode === 'per-row') return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const userId = refId('user' in input ? input.user : previous.user);
    if (!userId) return;
    const user = await api.object('sys_user').findOne({ where: { id: userId }, fields: ['id', 'name'] });
    const name = user && typeof user.name === 'string' ? user.name.trim() : '';
    input.name = name === '' ? null : name.slice(0, 255);
  },
};

export default [personName];
