// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../objects/_hook-api.js';
import { refId } from './refs.js';

/** What `project_member_job.hook.ts` does. */
export async function checkStaffedJob(ctx: HookContext): Promise<void> {
  const api = ctx.api as HookApi | undefined;
  const input = ctx.input as Record<string, unknown> | undefined;
  if (!api || !input) return;
  const previous = (ctx.previous ?? {}) as Record<string, unknown>;
  const now = (key: string): string => refId(key in input ? input[key] : previous[key]);
  const changes = (key: string): boolean => now(key) !== refId(previous[key]);
  const job = now('psa_project_job');
  if (!job || !['psa_project', 'psa_project_job', 'person'].some(changes)) return;
  const restoring = ctx.event === 'beforeRestore';
  // What comes back together with its project comes back as it stood, before the project and the job are there.
  if (restoring && !(await api.object('psa_project').findOne({ where: { id: now('psa_project') }, fields: ['id'] }))) return;
  const refuse = (reason?: string): Error => Object.assign(new Error(), { code: restoring ? 'RECORD_LOCKED' : 'VALIDATION_FAILED', ...(reason && { reason }) });
  const held = await api.object('psa_project_job').findOne({ where: { id: job }, fields: ['id', 'psa_project', 'active'] });
  if (!held || refId(held.psa_project) !== now('psa_project')) throw refuse();
  if (held.active === false) throw refuse('inactive');
  const person = now('person');
  if (person && !(await api.object('psa_person').findOne({ where: { user: person }, fields: ['id'] }))) throw refuse('not_in_people');
}
