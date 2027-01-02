// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook } from '@objectstack/spec/data';
import { keepNewHoursOfADay, keepSameHoursOfADay } from '../logic/hours_of_a_day.js';

/*
 * Rule 32 of docs/phases/02/design.md: one person has at most 24 hours on a day, over all projects, and none after the Sunday of this week in
 * the time zone of the company. Whoever writes them, and also when several are saved at once.
 *
 * ⛔ The timesheet is that of one project, so its turn is not enough: these hooks hold the user row of the person until the hours are saved. It comes
 * last, in the order that `time_entry_turn.hook.ts` names. So they run after `time_entry_closed_day.hook.ts`, which holds the timesheets, the
 * projects and the settings, and look at the hours as they are stored. `time_entry_week.hook.ts` takes the same row after them.
 */
const PRIORITY = 205;

const REFUSALS = {
  DAY_ABOVE_24_HOURS: {
    message: 'You have booked {{booked}} hours on {{day}} already, and with these it would be {{total}}. A day takes at most 24 hours, over all projects.',
    status: 400,
    params: ['day', 'booked', 'total'],
    reasons: {
      of_somebody_else: { message: 'With these hours this person would have more than 24 on {{day}}, over all projects. Ask them which hours they have booked that day.' },
    },
  },
  DAY_AFTER_THIS_WEEK: {
    message: '{{day}} is after this week. Hours can be booked through Sunday, {{sunday}}.',
    status: 400,
    params: ['day', 'sunday'],
  },
};

/** `time_entry_hours_of_a_day_new`: new hours, all of one save or import together. */
const newHours: Hook = {
  name: 'time_entry_hours_of_a_day_new',
  object: 'psa_time_entry',
  events: ['afterInsert'],
  batch: true,
  priority: PRIORITY,
  runAs: 'system',
  refusals: REFUSALS,
  description: 'Take no more than 24 new hours of a person on a day, and none after this week.',
  handler: keepNewHoursOfADay,
  capabilities: ['api.read', 'api.write'],
};

/** `time_entry_hours_of_a_day`: hours that are changed, moved to another day or restored. */
const sameHours: Hook = {
  name: 'time_entry_hours_of_a_day',
  object: 'psa_time_entry',
  events: ['afterUpdate', 'afterRestore'],
  priority: PRIORITY,
  runAs: 'system',
  refusals: REFUSALS,
  description: 'Keep the hours of a person at 24 on a day, and out of the weeks to come, when they are changed, moved or restored.',
  handler: keepSameHoursOfADay,
  capabilities: ['api.read', 'api.write'],
};

export default [newHours, sameHours];
