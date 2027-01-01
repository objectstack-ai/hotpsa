// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * Staffing rules: keep the project's Team and Project Manager in step, one row per person
 * per project, and the person's name copied as the row's title.
 *
 * The team sync runs as the system because both project fields are read-only to people.
 * A hook body runs with no module scope, so each one declares its own helpers.
 */
const projectTeamSync: Hook = {
  name: 'project_team_sync',
  object: 'psa_project_member',
  events: ['afterInsert', 'afterUpdate', 'afterDelete'],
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
    if (!api) return;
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
      let manager = '';
      for (const m of members) {
        const person = refId(m.person);
        if (!manager && person && m.responsibility === 'project_manager') manager = person;
      }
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
      const held = (Array.isArray(project.team_members) ? project.team_members : [])
        .map((v: unknown) => refId(v)).filter((v: string) => v !== '').sort();
      const sameTeam = held.length === team.length && held.every((v: string, i: number) => v === team[i]);
      const sameManager = refId(project.project_manager) === manager;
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
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 100,
  refusals: {
    DUPLICATE_VALUE: { message: 'This person is already staffed on this project. Change their existing staffing row instead of adding another.', status: 409 },
  },
  description: 'Refuse a second staffing row for the same person on the same project.',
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
    if (ctx.event === 'beforeUpdate' && !('person' in input) && !('psa_project' in input)) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const projectId = refId('psa_project' in input ? input.psa_project : previous.psa_project);
    const personId = refId('person' in input ? input.person : previous.person);
    if (!projectId || !personId) return;
    const rows = await api.object('psa_project_member').find({
      where: { psa_project: projectId, person: personId },
      fields: ['id'],
      top: 2,
    });
    if (rows.some((r) => r.id !== previous.id)) {
      throw refuse(
        'This person is already staffed on this project. Change their existing staffing row instead of adding another.',
        'DUPLICATE_VALUE',
        409,
      );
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

export default [projectTeamSync, projectMemberUnique, projectMemberPersonName];
