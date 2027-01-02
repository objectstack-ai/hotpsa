// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * Staffing rules: keep the project's Team and Project Manager in step, one row per person
 * and job on a project, and the person's name copied as the row's title.
 *
 * The staffing is where it stands who manages a project; the project holds a copy. A manager
 * chosen on the project arrives here as a staffing row (`project_staffing.hook.ts`).
 * The turn and the sync run as the system: whoever staffs a project need not be able to edit it.
 * A row that comes back from the recycle bin is judged and followed like a new one (`project_member_job.hook.ts` too).
 * A hook body runs with no module scope, so each one declares its own helpers.
 */
const projectStaffingTurn: Hook = {
  name: 'project_staffing_turn',
  object: 'psa_project_member',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete', 'beforeRestore'],
  priority: 50,
  runAs: 'system',
  refusals: {
    RECORD_LOCKED: { message: 'The project of this staffing row has just been deleted, so the row cannot be restored. Restore the project first.', status: 409 },
  },
  description: 'Let only one change at a time decide who is on a project, so that none of them overlooks another.',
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
    if (!api) return;
    if (ctx.event === 'beforeUpdate' && !('person' in input) && !('psa_project' in input) && !('psa_project_job' in input) && !('responsibility' in input)) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const ids = [refId(input.psa_project), refId(previous.psa_project)].filter((id, i, all) => id !== '' && all.indexOf(id) === i).sort();
    // Holds the project until this change is saved, and writes nothing to it. The next one waits here.
    // The staffing row comes first, as in a booking (`time_entry_turn.hook.ts`), so that the two never wait for each other.
    if (previous.id) await api.object('psa_project_member').find({ where: { id: previous.id }, fields: ['id'], lockRows: true });
    for (const id of ids) {
      const [held] = await api.object('psa_project').find({ where: { id }, fields: ['id'], lockRows: true });
      // Its project was deleted while this waited. A row that comes back together with its project is one of several, and comes before it.
      if (!held && ctx.event === 'beforeRestore' && ctx.dispatch?.mode === 'record') throw Object.assign(new Error(), { code: 'RECORD_LOCKED' });
    }
  },
};

const projectTeamSync: Hook = {
  name: 'project_team_sync',
  object: 'psa_project_member',
  events: ['afterInsert', 'afterUpdate', 'afterDelete', 'afterRestore'],
  priority: 100,
  runAs: 'system',
  description: 'Keep the project\'s Team and Project Manager in step with its staffing rows.',
  handler: async (ctx: HookContext) => {
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const api = ctx.api as HookApi | undefined;
    if (!api || ctx.referentialCascadeDelete) return; // the project itself is being deleted
    const input = (ctx.input ?? {}) as Record<string, unknown>;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const projectIds = [refId(input.psa_project), refId(previous.psa_project)]
      .filter((id, i, all) => id !== '' && all.indexOf(id) === i);

    for (const projectId of projectIds) {
      const members = await api.object('psa_project_member').find({
        where: { psa_project: projectId },
        fields: ['id', 'person', 'responsibility', 'created_at'],
        top: 500,
      });
      members.sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')));
      const team: string[] = [];
      const managers = members.filter((m) => m.responsibility === 'project_manager').map((m) => refId(m.person)).filter((id) => id !== '');
      for (const m of members) {
        const person = refId(m.person);
        if (person && team.indexOf(person) < 0) team.push(person);
      }
      team.sort();
      const project = await api.object('psa_project').findOne({
        where: { id: projectId },
        fields: ['id', 'team_members', 'project_manager'],
      });
      if (!project) continue;
      // Of several, the one who manages it now stays, and otherwise it is the first.
      const current = refId(project.project_manager);
      const manager = managers.indexOf(current) >= 0 ? current : managers[0] ?? '';
      const held = (Array.isArray(project.team_members) ? project.team_members : [])
        .map((v: unknown) => refId(v)).filter((v: string) => v !== '').sort();
      const sameTeam = held.length === team.length && held.every((v: string, i: number) => v === team[i]);
      const sameManager = current === manager;
      if (sameTeam && sameManager) continue;
      await api.object('psa_project').update(
        { id: projectId, team_members: team, project_manager: manager || null },
        { where: { id: projectId } },
      );
    }
  },
};

const projectMemberUnique: Hook = {
  name: 'project_member_unique',
  object: 'psa_project_member',
  events: ['beforeInsert', 'beforeUpdate', 'beforeRestore'],
  priority: 100,
  refusals: {
    DUPLICATE_VALUE: {
      message: 'This person is already on this job. Change their existing staffing row instead of adding another.',
      status: 409,
      reasons: { without_job: { message: 'This person is already staffed on this project without a job. Choose a job in their existing staffing row, or in this one.' } },
    },
  },
  description: 'Refuse a second staffing row for the same person on the same job.',
  handler: async (ctx: HookContext) => {
    function refuse(
      message: string,
      code: string,
      status: number,
      userMessage: string = message,
    ): Error {
      const err = new Error(message) as Error & {
        code: string;
        status: number;
        userMessage: string;
      };
      err.code = code;
      err.status = status;
      err.userMessage = userMessage;
      return err;
    }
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
    if (ctx.event === 'beforeUpdate' && !('person' in input) && !('psa_project' in input) && !('psa_project_job' in input)) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const projectId = refId('psa_project' in input ? input.psa_project : previous.psa_project);
    const personId = refId('person' in input ? input.person : previous.person);
    const jobId = refId('psa_project_job' in input ? input.psa_project_job : previous.psa_project_job);
    if (!projectId || !personId) return;
    const rows = await api.object('psa_project_member').find({
      where: { psa_project: projectId, person: personId },
      fields: ['id', 'psa_project_job'],
    });
    if (rows.some((r) => r.id !== previous.id && refId(r.psa_project_job) === jobId)) {
      throw Object.assign(refuse(
        'This person is already on this job. Change their existing staffing row instead of adding another.',
        'DUPLICATE_VALUE',
        409,
      ), jobId ? {} : { reason: 'without_job' });
    }
  },
};

const projectMemberPersonName: Hook = {
  name: 'project_member_person_name',
  object: 'psa_project_member',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 110,
  description: "Copy the person's name onto the staffing row; it is the row's title.",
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
    let personId = '';
    if ('person' in input) {
      personId = refId(input.person);
      if (!personId) {
        input.person_name = null;
        return;
      }
    } else if (ctx.event === 'beforeUpdate' && ctx.dispatch?.mode !== 'per-row'
      && (typeof previous.person_name !== 'string' || previous.person_name.trim() === '')) {
      personId = refId(previous.person);
    }
    if (!personId) return;
    const person = await api.object('sys_user').findOne({ where: { id: personId }, fields: ['id', 'name'] });
    const name = person && typeof person.name === 'string' ? person.name.trim() : '';
    input.person_name = name === '' ? null : name.slice(0, 255);
  },
};

export default [projectStaffingTurn, projectTeamSync, projectMemberUnique, projectMemberPersonName];
