// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
type Flow = Automation.Flow;

type Node = Flow['nodes'][number];
type Value = ReturnType<typeof cel>;

/** Saves one margin, which takes its name and manager anew. */
const takeAnew = (id: string, margin: Value): Node => ({
  id,
  type: 'update_record',
  label: 'Take its manager anew',
  config: { objectName: 'psa_project_cost', filter: { id: margin }, fields: { project_manager: null } },
});
/** The same, and a failure is noted instead of ending the run. */
const tried = (id: string, note: string, margin: Value, noted: Record<string, Value>): Node => ({
  id: `${id}_or_note`,
  type: 'try_catch',
  label: 'Check it, or note that it failed',
  config: {
    try: { nodes: [takeAnew(id, margin)], edges: [] },
    catch: { nodes: [{ id: note, type: 'assignment', label: 'Note it', config: { assignments: noted } }], edges: [] },
  },
});
const eachOf = (id: string, label: string, collection: Value, node: Node): Node => ({
  id,
  type: 'loop',
  label,
  config: { collection, iteratorVariable: 'item', body: { nodes: [node], edges: [] } },
});

/**
 * What is worked out again every night, for one day: today, unless it is started for another.
 *
 * ⛔ The run history shows an administrator every variable of a run. So nothing that tells a price or a cost goes into one: a step reads ids,
 * and the amounts are worked out where they are stored.
 *
 * Who reads the margin of a project follows each change at once (`project_cost.object.ts`). The run puts right what was changed past the
 * app: a margin that is saved without a manager is given that of its project by `project_cost_copies`, and the platform shares it anew. Where
 * nothing was wrong, the history of the project gets no line.
 */
export const NightlyFlow: Flow = {
  name: 'nightly',
  label: 'Nightly Run',
  description: 'Every night: takes the name and the manager of each project over to its margin again, so that nobody else reads it.',
  type: 'schedule',
  status: 'active',
  runAs: 'system',
  variables: [
    { name: 'day', type: 'date', isInput: true, isOutput: true },
    { name: 'margins', type: 'list', isInput: false, isOutput: false },
    { name: 'missed', type: 'list', isInput: false, isOutput: false, defaultValue: [] },
    { name: 'failed', type: 'list', isInput: false, isOutput: false, defaultValue: [] },
  ],
  nodes: [
    { id: 'start', type: 'start', label: 'Start (every night)', config: { schedule: { type: 'cron', expression: '0 1 * * *', timezone: 'UTC' } } },
    {
      id: 'choose_day',
      type: 'assignment',
      label: 'Today, unless a day is given',
      config: { assignments: { day: cel`has(vars.day) && vars.day != null && vars.day != "" ? isoDate(date(vars.day)) : isoDate(today())` } },
    },
    {
      id: 'find_margins',
      type: 'get_record',
      label: 'Find every project margin',
      config: { objectName: 'psa_project_cost', fields: ['id'], limit: 100000, outputVariable: 'margins' },
    },
    eachOf('each_margin', 'For each of them', cel`margins`, tried('check_margin', 'note_missed', cel`item.id`, { missed: cel`vars.missed + [item.id]` })),
    // One at a time here too: several saved in one write would all be given the manager of the last.
    eachOf('each_missed', 'Once more, for those that failed', cel`vars.missed`, tried('check_missed', 'note_failed', cel`item`, { failed: cel`vars.failed + [item]` })),
    { id: 'any_failed', type: 'decision', label: 'Did one fail again?' },
    {
      id: 'not_done',
      type: 'end',
      label: 'Not done',
      config: { outcome: 'refused', message: 'The nightly run went over every project, and could not put right the margin of some. Why stands in Setup, in the run history of Nightly Run, on the steps that failed.' },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e_start', source: 'start', target: 'choose_day', type: 'default' },
    { id: 'e_day', source: 'choose_day', target: 'find_margins', type: 'default' },
    { id: 'e_found', source: 'find_margins', target: 'each_margin', type: 'default' },
    { id: 'e_checked', source: 'each_margin', target: 'each_missed', type: 'default' },
    { id: 'e_missed', source: 'each_missed', target: 'any_failed', type: 'default' },
    { id: 'e_failed', source: 'any_failed', target: 'not_done', type: 'conditional', label: 'yes', condition: P`size(vars.failed) > 0` },
    { id: 'e_none', source: 'any_failed', target: 'end', type: 'conditional', label: 'no', condition: P`size(vars.failed) == 0` },
  ],
};

/** The same, started by an administrator: after a day on which the server stood still, or for another day. */
export const NightlyByHandFlow: Flow = {
  name: 'nightly_by_hand',
  label: 'Run the Nightly Run Now',
  description: 'An administrator starts the nightly run for a day.',
  type: 'screen',
  status: 'active',
  runAs: 'user',
  requiredPermissions: ['setup.write'],
  successMessage: 'The nightly run is done for {{ done.day }}.',
  errorMessage: 'The nightly run did not finish. Its steps are under Setup, in the run history of Nightly Run.',
  variables: [
    { name: 'day', type: 'date', isInput: true, isOutput: false },
    { name: 'done', type: 'object', isInput: false, isOutput: false },
  ],
  nodes: [
    { id: 'start', type: 'start', label: 'Start' },
    {
      id: 'ask_day',
      type: 'screen',
      label: 'Day',
      config: {
        title: 'Run the nightly run now',
        description: 'It usually runs by itself every night. Leave the day empty for today.',
        fields: [{ name: 'day', label: 'Day', type: 'date', required: false }],
      },
    },
    {
      id: 'run',
      type: 'subflow',
      label: 'Nightly Run',
      config: { flowName: 'nightly', outputVariable: 'done', input: { day: cel`has(vars.day) ? vars.day : null` } },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e_start', source: 'start', target: 'ask_day', type: 'default' },
    { id: 'e_asked', source: 'ask_day', target: 'run', type: 'default' },
    { id: 'e_done', source: 'run', target: 'end', type: 'default' },
  ],
};
