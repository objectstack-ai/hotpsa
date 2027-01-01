// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';

/** Tells the person that their approved timesheet was sent back, and why. */
export const TimesheetSentBackFlow: Automation.Flow = {
  name: 'timesheet_sent_back',
  label: 'Timesheet Sent Back',
  description: 'When an approved timesheet is sent back: tells the person whose hours they are, with the reason.',
  type: 'record_change',
  status: 'active',
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (timesheet sent back)',
      config: {
        objectName: 'psa_timesheet',
        triggerType: 'record-after-update',
        condition: P`previous.status == "approved" && record.status == "draft" && record.owner_id != null`,
      },
    },
    {
      id: 'tell_person',
      type: 'notify',
      label: 'Tell the Person',
      config: {
        recipients: cel`record.owner_id`,
        title: 'Your timesheet was sent back: {{ record.name }}',
        message: 'Correct it and submit it again. Reason: {{ record.sent_back_reason }}',
        channels: ['inbox'],
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e_start', source: 'start', target: 'tell_person', type: 'default' },
    { id: 'e_told', source: 'tell_person', target: 'end', type: 'default' },
  ],
};
