// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * A project belongs to whoever manages it. The platform lets the owner of a record read and edit it, so an owner of their own would keep a
 * project that they handed over, and could make themselves its manager again. Runs as the system: the caller need not reach the project.
 */
const projectOwner: Hook = {
  name: 'project_owner',
  object: 'psa_project',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 110,
  runAs: 'system',
  description: 'Make the project manager the owner of the project, and nobody when it has none. Only a new project without a manager stays with who made it.',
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
    if (ctx.event === 'beforeInsert') {
      const manager = refId(input.project_manager);
      if (manager) input.owner_id = manager;
      return;
    }
    if ('project_manager' in input) {
      input.owner_id = refId(input.project_manager) || null;
    } else if ('owner_id' in input) {
      const id = ((ctx.previous ?? {}) as Record<string, unknown>).id;
      const [held] = await api.object('psa_project').find({ where: { id }, fields: ['id', 'project_manager'], lockRows: true });
      input.owner_id = refId(held?.project_manager) || null;
    }
  },
};

export default projectOwner;
