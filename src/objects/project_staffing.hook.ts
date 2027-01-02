// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * The project manager as chosen on the project. The staffing says who manages it; the project
 * holds a copy, so what is chosen here is carried into the staffing in the same transaction.
 * Both run as the system: who may edit the project decides who manages it.
 */
const projectManagerNeeded: Hook = {
  name: 'project_manager_needed',
  object: 'psa_project',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 100,
  runAs: 'system',
  refusals: {
    VALIDATION_FAILED: {
      message: 'An active project needs a project manager. Edit the project and choose somebody under Project Manager.',
      status: 400,
    },
    CONCURRENT_UPDATE: {
      message: 'Somebody else has just changed the project manager. Load the project again, and choose once more if it is still needed.',
      status: 409,
    },
  },
  description: 'Refuse an Active project without a project manager. One that was Active without a manager before this rule can still be saved.',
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
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    let before: Record<string, unknown> = {};
    if (ctx.event === 'beforeUpdate') {
      if (!('project_manager' in input) && input.status !== 'active') return;
      // Everybody takes a staffing row first and the project second, so that no two wait for each other: a booking, a change
      // of the staffing, and this. Only `project_team_sync` comes without: it holds the project already, and changes no further
      // staffing row. It is the one that writes the team as the system. `team_members` is read-only, so nobody who
      // calls the app can send it, and a hook that a customer adds to choose a manager does not write it.
      if ('project_manager' in input && !(ctx.session?.isSystem && 'team_members' in input)) {
        const rows = await api.object('psa_project_member').find({
          where: { psa_project: previous.id, person: { $in: [refId(previous.project_manager), refId(input.project_manager)] } },
          fields: ['id'],
        });
        for (const id of rows.map((row) => String(row.id)).sort()) await api.object('psa_project_member').find({ where: { id }, fields: ['id'], lockRows: true });
      }
      // Holds the project until this write is saved, so the manager cannot leave while it becomes Active.
      const [held] = await api.object('psa_project').find({
        where: { id: previous.id },
        fields: ['id', 'status', 'project_manager'],
        lockRows: true,
      });
      if (!held) return;
      before = held;
      if ('project_manager' in input && refId(held.project_manager) !== refId(previous.project_manager)) {
        throw Object.assign(new Error(), { code: 'CONCURRENT_UPDATE' });
      }
    }
    const status = 'status' in input ? input.status : before.status;
    const manager = refId('project_manager' in input ? input.project_manager : before.project_manager);
    const wasSo = before.status === 'active' && refId(before.project_manager) === '';
    if (status === 'active' && manager === '' && !wasSo) throw Object.assign(new Error(), { code: 'VALIDATION_FAILED' });
  },
};

const projectManagerStaffed: Hook = {
  name: 'project_manager_staffed',
  object: 'psa_project',
  events: ['afterInsert', 'afterUpdate'],
  priority: 100,
  runAs: 'system',
  description: 'Put the chosen project manager on the staffing, and take the one before off it.',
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
    if (!api || !('project_manager' in input)) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const projectId = refId(previous.id) || refId((ctx.result ?? {}) as Record<string, unknown>);
    const chosen = refId(input.project_manager);
    const former = refId(previous.project_manager);
    if (!projectId || chosen === former) return;

    // One row for each job of theirs.
    const rowsOf = async (person: string): Promise<Record<string, unknown>[]> =>
      (await api.object('psa_project_member').find({ where: { psa_project: projectId, person }, fields: ['id', 'responsibility', 'created_at'] }))
        .sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')) || String(a.id).localeCompare(String(b.id)));
    if (chosen) {
      const rows = await rowsOf(chosen);
      const [row] = rows;
      if (!row) {
        await api.object('psa_project_member').insert({ psa_project: projectId, person: chosen, responsibility: 'project_manager' });
      } else if (!rows.some((one) => one.responsibility === 'project_manager')) {
        await api.object('psa_project_member').update({ id: String(row.id), responsibility: 'project_manager' }, { where: { id: row.id } });
      }
    }
    // After a change of the staffing itself the former manager is off it, or on it as something else. What else they do on the project stays.
    for (const row of former ? await rowsOf(former) : []) {
      if (row.responsibility === 'project_manager') await api.object('psa_project_member').delete({ where: { id: row.id } });
    }
  },
};

export default [projectManagerNeeded, projectManagerStaffed];
