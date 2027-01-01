// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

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

/**
 * Being active decides with the mark who sees cost, and a project director keeps the people: what is taken from somebody, somebody else gives
 * back. It asks who signs in and not what changes them, so an import and a change of several at once are refused too.
 */
const personActive: Hook = {
  name: 'person_active',
  object: 'psa_person',
  events: ['beforeUpdate'],
  priority: 50,
  refusals: {
    FORBIDDEN: {
      message: 'Nobody changes Active on their own entry. Ask somebody else who keeps the people, a project director or a project accountant.',
      status: 403,
    },
  },
  description: 'Leave Active on a person to somebody else.',
  handler: async (ctx: HookContext) => {
    const input = (ctx.input ?? {}) as Record<string, unknown>;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    if (!('active' in input) || !ctx.user?.id) return;
    const { user } = previous;
    const person = user && typeof user === 'object' ? (user as Record<string, unknown>).id : user;
    if (person === ctx.user.id && Boolean(input.active) !== Boolean(previous.active)) {
      throw Object.assign(new Error('Nobody changes Active on their own entry.'), { code: 'FORBIDDEN' });
    }
  },
};

export default [personName, personActive];
