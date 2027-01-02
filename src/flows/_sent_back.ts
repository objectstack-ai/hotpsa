// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';

/** Tells the person that something of theirs was sent back after its approval, and why. */
export const sentBackFlow = (of: { name: string; label: string; description: string; object: string; start: string; title: string }): Automation.Flow => ({
  name: of.name,
  label: of.label,
  description: of.description,
  type: 'record_change',
  status: 'active',
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: of.start,
      config: {
        objectName: of.object,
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
        title: of.title,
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
});
