// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';

const TELL: Automation.Flow['nodes'][number] = {
  id: 'tell_person',
  type: 'notify',
  label: 'Tell the Person',
  config: {
    recipients: cel`item.owner_id`,
    title: 'Your expense waits with the former project manager: {{ item.name }}',
    message: 'The project {{ record.name }} has another manager now. Recall the expense and submit it again: it then goes to the new one, or to a project director when that is you.',
    sourceObject: 'psa_expense',
    sourceId: cel`item.id`,
    channels: ['inbox'],
  },
};

/**
 * A project gets another manager while expenses wait for the one before: tells each person how theirs reaches the new one.
 *
 * PLATFORM-GAP objectstack-ai/objectstack#47724: an app cannot hand a waiting request to somebody else (`_approval.ts`). With that, the request
 * follows by itself, and this message goes.
 */
export const ExpenseWaitsFlow: Automation.Flow = {
  name: 'expense_waits',
  label: 'Expense Waits with the Former Manager',
  description: 'When a project gets another manager: tells whoever has an expense waiting for the former one to recall it and submit it again.',
  type: 'record_change',
  status: 'active',
  runAs: 'system',
  variables: [
    { name: 'waiting', type: 'list', isInput: false, isOutput: false },
    { name: 'missed', type: 'list', isInput: false, isOutput: false, defaultValue: [] },
  ],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (another project manager)',
      config: {
        objectName: 'psa_project',
        triggerType: 'record-after-update',
        condition: P`record.project_manager != null && previous.project_manager != null && record.project_manager != previous.project_manager`,
      },
    },
    {
      id: 'find_waiting',
      type: 'get_record',
      label: 'Find what waits for the former one',
      config: {
        objectName: 'psa_expense',
        filter: { psa_project: cel`record.id`, status: 'submitted', approver: cel`previous.project_manager` },
        fields: ['id', 'name', 'owner_id'],
        limit: 10000,
        outputVariable: 'waiting',
      },
    },
    {
      id: 'each_waiting',
      type: 'loop',
      label: 'For each of them',
      config: {
        collection: cel`waiting`,
        iteratorVariable: 'item',
        body: {
          nodes: [{ id: 'tell_or_go_on', type: 'try_catch', label: 'Tell them, or go on with the next', config: { try: { nodes: [TELL], edges: [] }, catch: { nodes: [{ id: 'note_missed', type: 'assignment', label: 'Note it', config: { assignments: { missed: cel`vars.missed + [item.id]` } } }], edges: [] } } }],
          edges: [],
        },
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e_start', source: 'start', target: 'find_waiting', type: 'default' },
    { id: 'e_found', source: 'find_waiting', target: 'each_waiting', type: 'default' },
    { id: 'e_told', source: 'each_waiting', target: 'end', type: 'default' },
  ],
};
