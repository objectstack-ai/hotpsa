// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';

/**
 * A project belongs to nobody. Its manager and its team reach it through the sharing rules alone, which follow every change.
 */
const projectOwner: Hook = {
  name: 'project_owner',
  object: 'psa_project',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 110,
  description: 'Leave the project without an owner.',
  handler: async (ctx: HookContext) => {
    const input = ctx.input as Record<string, unknown> | undefined;
    if (input && (ctx.event === 'beforeInsert' || 'owner_id' in input)) input.owner_id = null;
  },
};

export default projectOwner;
