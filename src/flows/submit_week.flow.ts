// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';

export const SubmitWeekFlow: Automation.Flow = {
  name: 'submit_week',
  label: 'Submit Week',
  description: 'Submits every timesheet of a week that is a draft or came back, one by one, and says which ones were refused and why.',
  type: 'autolaunched',
  status: 'active',
  runAs: 'user',
  variables: [
    { name: 'recordId', type: 'text', isInput: true },
    { name: 'done', type: 'list', defaultValue: [] },
    { name: 'left', type: 'list', defaultValue: [] },
    // Without a value, so that the dialog leaves out what there is not. ⛔ Not an `end` that refuses: the console then shows an empty dialog after its own.
    { name: 'submitted', type: 'list', isOutput: true },
    { name: 'refused', type: 'list', isOutput: true },
    { name: 'nothing', type: 'list', isOutput: true },
  ],
  nodes: [
    { id: 'start', type: 'start', label: 'Start' },
    { id: 'week', type: 'get_record', label: 'Week', config: { objectName: 'psa_person_week', filter: { id: cel`recordId` }, outputVariable: 'week' } },
    {
      id: 'sheets', type: 'get_record', label: 'Timesheets',
      config: { objectName: 'psa_timesheet', filter: { owner_id: cel`week.person`, period_start: cel`week.week_start`, status: { $in: ['draft', 'rejected'] } }, limit: 500, outputVariable: 'sheets' },
    },
    {
      id: 'each', type: 'loop', label: 'Each Timesheet',
      config: {
        collection: cel`sheets`, iteratorVariable: 'sheet',
        body: {
          nodes: [{
            id: 'one', type: 'try_catch', label: 'Submit One',
            config: {
              try: {
                nodes: [
                  { id: 'submit', type: 'update_record', label: 'Submit', config: { objectName: 'psa_timesheet', filter: { id: cel`sheet.id` }, fields: { status: 'submitted' } } },
                  { id: 'note_submitted', type: 'assignment', label: 'Submitted', config: { assignments: { done: cel`done + [{'project': sheet.name}]` } } },
                ],
                edges: [{ id: 'e', source: 'submit', target: 'note_submitted', type: 'default' }],
              },
              catch: { nodes: [{ id: 'note_refused', type: 'assignment', label: 'Refused', config: { assignments: { left: cel`left + [{'project': sheet.name, 'reason': vars["$error"].message}]` } } }], edges: [] },
            },
          }],
          edges: [],
        },
      },
    },
    { id: 'end', type: 'end', label: 'End' },
    { id: 'some', type: 'assignment', label: 'What Was Submitted', config: { assignments: { submitted: cel`done` } } },
    { id: 'others', type: 'assignment', label: 'What Was Refused', config: { assignments: { refused: cel`left` } } },
    { id: 'none', type: 'assignment', label: 'Nothing to Submit', config: { assignments: { nothing: cel`[{'reason': 'There is nothing left to submit in this week. If hours are missing, save them first.'}]` } } },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'week', type: 'default' },
    { id: 'e2', source: 'week', target: 'sheets', type: 'default' },
    { id: 'e3', source: 'sheets', target: 'each', type: 'default', condition: cel`size(sheets) > 0` },
    { id: 'e5', source: 'sheets', target: 'none', type: 'default', condition: cel`size(sheets) == 0` },
    { id: 'e4', source: 'each', target: 'some', type: 'default', condition: cel`size(done) > 0` },
    { id: 'e6', source: 'each', target: 'others', type: 'default', condition: cel`size(left) > 0` },
    { id: 'e7', source: 'none', target: 'end', type: 'default' },
    { id: 'e8', source: 'some', target: 'end', type: 'default' },
    { id: 'e9', source: 'others', target: 'end', type: 'default' },
  ],
};
