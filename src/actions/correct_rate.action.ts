// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';
import { SeePrice } from '../security/capabilities.js';
import { correctRate } from '../logic/correct_rate.js';

/**
 * Put a wrongly typed bill rate right (rule 3 of `docs/phases/02/design.md`), by the project's manager or a project director. `src/logic/correct_rate.ts`
 * says what it changes and in which steps.
 *
 * It is pressed twice. Without *Hours to Change*, or with another number than is there, it changes nothing and answers how many hours of which days
 * carry the wrong price; the dialog stays open with what was typed. So nobody changes hours that they were not told of, over the API either.
 *
 * ⛔ That sum is the server's to say: most of these hours are drafts of others, which a project manager does not read. And no sentence here names a price.
 */
export const CorrectRateAction: Action = {
  name: 'correct_rate',
  label: 'Correct Rate',
  objectName: 'psa_project_job',
  icon: 'badge-check',
  type: 'script',
  locations: ['record_page'],
  component: 'action:menu',
  requiredPermissions: [SeePrice.name],
  visible: P`current_user.can("psa_project_job", "edit")`,
  description: 'For a price that was typed wrongly. Hours that are not submitted and carry the wrong price take the right one, also on closed days, and so does the job. Submitted and approved hours keep theirs. For a price that is new from now on, choose Edit instead.',
  params: [
    { name: 'rate_before', field: 'rate_before', objectOverride: 'psa_rate_change', required: true, helpText: 'The price that the hours carry now by mistake.' },
    { name: 'rate_after', field: 'rate_after', objectOverride: 'psa_rate_change', required: true, helpText: 'The price that they should have.' },
    { name: 'from_day', label: 'Leave Out Hours Before', type: 'date', required: false, helpText: 'Fill it in when the old price was right until then. Left empty, all days count.' },
    { name: 'reason', field: 'reason', objectOverride: 'psa_rate_change', required: true },
    { name: 'hours', label: 'Hours to Change', type: 'number', required: false, helpText: 'Leave it empty first. You are then told how many hours of which days will change, and nothing is changed yet. Enter that number to go on.' },
  ],
  submitText: 'Correct Rate',
  refusals: {
    HOURS_TO_CONFIRM: {
      message: 'Nothing is changed yet. {{hours}} hours will take the right price: {{days}}. Enter {{hours}} under Hours to Change to go on.',
      status: 409,
      params: ['hours', 'days'],
      reasons: {
        another: { message: 'Nothing is changed. It is {{hours}} hours that will take the right price: {{days}}. Enter {{hours}} under Hours to Change to go on.' },
        job_alone: { message: 'Nothing is changed yet. No hours will change, only the price of the job. Enter 0 under Hours to Change to go on.' },
      },
    },
    VALIDATION_FAILED: {
      message: 'Enter both prices, with two decimals at most and not below zero.',
      status: 400,
      reasons: {
        same: { message: 'The wrong price and the right one are the same.' },
        day: { message: 'Enter the day under Leave Out Hours Before as a date, or leave it empty.' },
        reason: { message: 'Say why the price is changed.' },
        long: { message: 'The reason is longer than 1,000 characters. Say it in fewer words.' },
        nothing: { message: 'Neither the job nor any of its hours that are not submitted carry this wrong price. Submitted hours are rejected first, and approved ones sent back.' },
      },
    },
    FORBIDDEN: { message: 'Only the project\'s manager or a project director corrects the price of a job.', status: 403 },
  },
  handler: correctRate,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
  successMessage: 'The price is put right.',
  outcomeMessages: {
    done: '{{ result.hours }} hours took the right price.',
    partly: '{{ result.hours }} hours took the right price, and {{ result.left }} still carry the wrong one. Choose Correct Rate once more.',
  },
  outcomeSeverity: { partly: 'warning' },
  refreshAfter: true,
};
