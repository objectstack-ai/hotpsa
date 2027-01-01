// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * The record of cost beside each project (`project_cost.object.ts`). All of it runs as the system: nobody may write one.
 *
 * Whoever wants the copies on it put right saves it with any of them, and `project_cost_copies` takes them from the project, whatever
 * was sent. So a change of the project, the nightly run and a write by hand all end in the same place.
 */
const projectCostCopies: Hook = {
  name: 'project_cost_copies',
  object: 'psa_project_cost',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 100,
  runAs: 'system',
  description: 'Take the name and the project manager from the project, and leave the record without an owner.',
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
    // A new sum of the hours touches none of it.
    if (ctx.event === 'beforeUpdate' && !['owner_id', 'name', 'psa_project', 'project_manager'].some((key) => key in input)) return;
    // Several saved in one write share one payload: each would be given the manager of the last.
    if (ctx.dispatch?.mode === 'per-row') throw new Error('Project margins are saved one at a time.');
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const id = refId('psa_project' in input ? input.psa_project : previous.psa_project);
    // Holds the project until this is saved: a change of its manager comes either before it or after it, and is never overwritten.
    const [project] = id
      ? await api.object('psa_project').find({ where: { id }, fields: ['id', 'name', 'project_manager'], lockRows: true })
      : [];
    input.owner_id = null;
    input.name = project?.name ?? null;
    input.project_manager = refId(project?.project_manager) || null;
  },
};

const projectCostFollows: Hook = {
  name: 'project_cost_follows',
  object: 'psa_project',
  events: ['afterInsert', 'afterUpdate'],
  // After `project_manager_staffed`, which may change the manager once more.
  priority: 200,
  runAs: 'system',
  description: 'Give a new project its record of cost, and carry a new name or manager to it in the same moment.',
  handler: async (ctx: HookContext) => {
    const api = ctx.api as HookApi | undefined;
    const input = (ctx.input ?? {}) as Record<string, unknown>;
    if (!api) return;
    if (ctx.event === 'afterUpdate' && !('name' in input) && !('project_manager' in input)) return;
    const id = String(((ctx.previous ?? ctx.result ?? {}) as Record<string, unknown>).id ?? '');
    if (!id) return;
    const kept = await api.object('psa_project_cost').findOne({ where: { psa_project: id }, fields: ['id'] });
    if (!kept) await api.object('psa_project_cost').insert({ psa_project: id });
    else await api.object('psa_project_cost').update({ id: String(kept.id), project_manager: null }, { where: { id: kept.id } });
  },
};

const timesheetProjectCost: Hook = {
  name: 'timesheet_project_cost',
  object: 'psa_timesheet',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 120,
  runAs: 'system',
  description: "Point a timesheet to its project's record of cost, which sums the approved ones.",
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
    if (ctx.event === 'beforeUpdate' && !('psa_project' in input) && !('project_cost' in input)) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const id = refId('psa_project' in input ? input.psa_project : previous.psa_project);
    const cost = id ? await api.object('psa_project_cost').findOne({ where: { psa_project: id }, fields: ['id'] }) : null;
    input.project_cost = cost ? cost.id : null;
  },
};

export default [projectCostCopies, projectCostFollows, timesheetProjectCost];
