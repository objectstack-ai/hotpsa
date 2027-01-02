// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { HookApi } from '../objects/_hook-api.js';
import { isBilled, refId } from './refs.js';

type Doc = Record<string, unknown>;
const refuse = (code: string, reason: string, params?: Doc): Error => Object.assign(new Error(), { code, reason, ...(params && { params }) });

/**
 * The job that hours are booked on (rule 1 of `docs/phases/02/design.md`): the one that was chosen, or the only one that the person has on the
 * project. `asked`: somebody books, so what does not fit is refused. Otherwise it is the app itself, which books what it is given.
 */
export async function jobOfHours(api: HookApi, project: Doc, person: string, chosen: string, asked: boolean): Promise<Doc | null> {
  const fields = ['id', 'name', 'psa_project', 'rate_card', 'bill_rate', 'is_billable', 'active'];
  const name = String(project.name ?? '');
  const staffing = await api.object('psa_project_member').find({ where: { psa_project: project.id, person }, fields: ['id', 'psa_project_job'] });
  const ids = staffing.map((row) => refId(row.psa_project_job)).filter((id, i, all) => id !== '' && all.indexOf(id) === i);
  if (!asked) {
    const id = chosen || (ids.length === 1 ? ids[0] : '');
    const job = id ? await api.object('psa_project_job').findOne({ where: { id }, fields }) : null;
    return job && refId(job.psa_project) === project.id ? job : null;
  }
  if (staffing.length === 0) throw refuse('FORBIDDEN', 'named', { project: name });
  if (!(await api.object('psa_person').findOne({ where: { user: person }, fields: ['id'] }))) throw refuse('FORBIDDEN', 'not_in_people');
  const jobs = ids.length === 0 ? [] : (await api.object('psa_project_job').find({ where: { id: { $in: ids } }, fields })).filter((job) => job.active !== false);
  if (jobs.length === 0) throw refuse('VALIDATION_FAILED', 'no_job', { project: name });
  const names = jobs.map((job) => String(job.name ?? '')).sort().join(', ');
  if (chosen) {
    const job = jobs.find((one) => one.id === chosen);
    if (!job) throw refuse('VALIDATION_FAILED', 'not_their_job', { project: name, jobs: names });
    return job;
  }
  if (jobs.length > 1) throw refuse('VALIDATION_FAILED', 'choose_job', { project: name, jobs: names });
  return jobs[0];
}

/** Whether the customer pays: the project, the job and the hours themselves all have to say so (rule 4). */
export const isBillable = (project: Doc | null, job: Doc | null, notBillable: unknown): boolean =>
  isBilled(project?.billing_type) && job !== null && job.is_billable !== false && notBillable !== true;
