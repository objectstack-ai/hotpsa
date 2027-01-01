// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * Who sees the weeks of a person follows the projects: the managers of the active ones that the person is on. A former manager
 * loses them in the same save. As the system, since whoever staffs a project need not see these weeks.
 *
 * The two that run before the save hold everybody on the project at once, so that two such changes never wait for each other.
 * ⛔ In the order that `person_week.hook.ts` names.
 */
const projectWeekTurn: Hook = {
  name: 'project_week_turn',
  object: 'psa_project',
  events: ['beforeUpdate'],
  priority: 110,
  runAs: 'system',
  description: 'Let a change of the project manager or the status wait for the weeks of the people on the project.',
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
    if (!api || !previous.id) return;
    const changed = ('status' in input && input.status !== previous.status)
      || ('project_manager' in input && refId(input.project_manager) !== refId(previous.project_manager));
    if (!changed) return;
    await api.object('psa_project').find({ where: { id: previous.id }, fields: ['id'], lockRows: true });
    const staffed = await api.object('psa_project_member').find({ where: { psa_project: previous.id }, fields: ['id', 'person'] });
    const people = [...staffed.map((one) => refId(one.person)), refId(input.project_manager), refId(previous.project_manager)]
      .filter((id, i, all) => id !== '' && all.indexOf(id) === i).sort();
    if (people.length > 0) await api.object('sys_user').find({ where: { id: { $in: people } }, fields: ['id'], lockRows: true });
  },
};

const staffingWeekTurn: Hook = {
  name: 'staffing_week_turn',
  object: 'psa_project_member',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  priority: 60,
  runAs: 'system',
  description: 'Let a change of the staffing wait for the weeks of the people on the project.',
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
    if (!api) return;
    if (ctx.event === 'beforeUpdate' && !('person' in input) && !('psa_project' in input) && !('responsibility' in input)) return;
    // `project_staffing_turn` holds the projects already.
    const projects = [refId(input.psa_project), refId(previous.psa_project)].filter((id, i, all) => id !== '' && all.indexOf(id) === i);
    const staffed = projects.length === 0 ? [] : await api.object('psa_project_member').find({ where: { psa_project: { $in: projects } }, fields: ['id', 'person'] });
    const people = [...staffed.map((one) => refId(one.person)), refId(input.person), refId(previous.person)]
      .filter((id, i, all) => id !== '' && all.indexOf(id) === i).sort();
    if (people.length > 0) await api.object('sys_user').find({ where: { id: { $in: people } }, fields: ['id'], lockRows: true });
  },
};

const weekManagers = (hook: Pick<Hook, 'name' | 'object' | 'events' | 'description'>): Hook => ({
  ...hook,
  priority: 200,
  runAs: 'system',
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
    if (!api) return;
    const unique = (ids: string[]): string[] => ids.filter((id, i, all) => id !== '' && all.indexOf(id) === i).sort();
    let people: string[];
    if (ctx.object === 'psa_project') {
      const changed = ('status' in input && input.status !== previous.status)
        || ('project_manager' in input && refId(input.project_manager) !== refId(previous.project_manager));
      if (!changed) return;
      people = unique((await api.object('psa_project_member').find({ where: { psa_project: previous.id }, fields: ['id', 'person'] })).map((one) => refId(one.person)));
    } else {
      if (ctx.event === 'afterUpdate' && !('person' in input) && !('psa_project' in input)) return;
      people = unique([refId(input.person), refId(previous.person)]);
    }
    const weeks = people.length === 0 ? [] : await api.object('psa_person_week').find({ where: { person: { $in: people } }, fields: ['id', 'person', 'managers'] });
    for (const person of unique(weeks.map((one) => refId(one.person)))) {
      const staffed = await api.object('psa_project_member').find({ where: { person }, fields: ['id', 'psa_project'] });
      const projects = staffed.length === 0 ? [] : await api.object('psa_project').find({
        where: { id: { $in: staffed.map((one) => refId(one.psa_project)) }, status: 'active' },
        fields: ['id', 'project_manager'],
      });
      const managers = unique(projects.map((one) => refId(one.project_manager)).filter((id) => id !== person));
      for (const week of weeks.filter((one) => refId(one.person) === person)) {
        const held = unique((Array.isArray(week.managers) ? week.managers : []).map((one: unknown) => refId(one)));
        if (held.join() !== managers.join()) await api.object('psa_person_week').update({ id: String(week.id), managers }, { where: { id: week.id } });
      }
    }
  },
});

const projectWeekManagers = weekManagers({
  name: 'project_week_managers',
  object: 'psa_project',
  events: ['afterUpdate'],
  description: 'Show the weeks of the people on a project to whoever manages it while it is active, and to nobody who did before.',
});
const staffingWeekManagers = weekManagers({
  name: 'staffing_week_managers',
  object: 'psa_project_member',
  events: ['afterInsert', 'afterUpdate', 'afterDelete'],
  description: 'Show the weeks of a person to the managers of the active projects that they are on.',
});

export default [projectWeekTurn, staffingWeekTurn, projectWeekManagers, staffingWeekManagers];
