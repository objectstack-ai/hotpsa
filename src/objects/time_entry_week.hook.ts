// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook } from '@objectstack/spec/data';
import { followNewHours, followSameHours } from '../logic/weeks_follow.js';

/*
 * Hours that are booked, moved or deleted reach the week of their person and its rows, and make their next week ahead. As the system, since nobody
 * writes what a week says. After `time_entry_closed_day.hook.ts`, which holds the settings, and `time_entry_hours_of_a_day.hook.ts`.
 */
const PRIORITY = 210;

/** `time_entry_week_new`: new hours, all of one save or import together. */
const newHours: Hook = {
  name: 'time_entry_week_new',
  object: 'psa_time_entry',
  events: ['afterInsert'],
  batch: true,
  priority: PRIORITY,
  runAs: 'system',
  description: 'Keep the week of a person in step with their new hours, and take Nothing to Book away when hours are booked after all.',
  handler: followNewHours,
  capabilities: ['api.read', 'api.write'],
};

/** `time_entry_week`: hours that are changed, moved, deleted or restored. */
const sameHours: Hook = {
  name: 'time_entry_week',
  object: 'psa_time_entry',
  events: ['afterUpdate', 'afterDelete', 'afterRestore'],
  priority: PRIORITY,
  runAs: 'system',
  description: 'Keep the week of a person in step with hours that are changed, moved, deleted or restored.',
  handler: followSameHours,
  capabilities: ['api.read', 'api.write'],
};

export default [newHours, sameHours];
