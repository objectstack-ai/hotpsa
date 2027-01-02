// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook } from '@objectstack/spec/data';
import { keepNewOnce, keepSameOnce } from '../logic/time_entry_once.js';
import { CLOSED } from './time_entry_closed_day.hook.js';

/*
 * The hours of a person on a job and a day stand in one entry, so that a cell of My Week is one entry. These hooks say so in a sentence, and write
 * the key whose unique index refuses what two servers save at once. After `time_entry_costing`, which finds the person and the job.
 */
const PRIORITY = 160;

const REFUSALS = {
  DUPLICATE_VALUE: {
    message: 'You have booked {{hours}} hours on {{day}} for {{job}} already. Change those instead: a job takes one time entry a day.',
    status: 409,
    params: ['hours', 'day', 'job'],
    reasons: {
      twice: { message: '{{day}} stands here twice for {{job}}. A job takes one time entry a day, so add the hours together in one.' },
      stood_twice: { message: 'There are several time entries on {{day}} for {{job}}, from before HotPSA kept them in one. Delete all but one of them, or move them to other days. Then change the one that is left.' },
      of_somebody_else: { message: 'There are hours of this person on {{day}} for {{job}} already. Change those instead: a job takes one time entry a day.' },
    },
  },
  RECORD_LOCKED: {
    message: 'There are other hours on {{day}} for {{job}} now, and a job takes one time entry a day. So these cannot be restored. Change the others instead.',
    status: 409,
    params: ['day', 'job', 'hours', 'closed'],
    // On a closed day there is nothing to change instead.
    reasons: { closed: { message: CLOSED.message } },
  },
};

/** `time_entry_once_new`: new hours, all of one save or import together. */
const newHours: Hook = {
  name: 'time_entry_once_new',
  object: 'psa_time_entry',
  events: ['beforeInsert'],
  batch: true,
  priority: PRIORITY,
  runAs: 'system',
  refusals: REFUSALS,
  description: 'Keep the hours of a person on a job and a day in one time entry.',
  handler: keepNewOnce,
  capabilities: ['api.read'],
};

/** `time_entry_once`: hours that move to another day, job or timesheet, or are restored. */
const sameHours: Hook = {
  name: 'time_entry_once',
  object: 'psa_time_entry',
  events: ['beforeUpdate', 'beforeRestore'],
  priority: PRIORITY,
  runAs: 'system',
  refusals: REFUSALS,
  description: 'Keep one time entry for a person, a job and a day when hours are moved or restored.',
  handler: keepSameOnce,
  capabilities: ['api.read'],
};

export default [newHours, sameHours];
