// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { ObjectSchema, Field } from '@objectstack/spec/data';

/**
 * What holds for the whole company, in one row. `src/data/settings.seed.ts` makes it, and nobody adds or deletes one.
 *
 * *Time Is Closed Through* is read-only, so that no form, import or call writes it: only Close Time and Open Time Again do
 * (`src/actions`), and only for a project accountant. `time_entry_closed_day.hook.ts` keeps the hours up to it as they are.
 */
export const Settings = ObjectSchema.create({
  name: 'psa_settings',
  label: 'Settings',
  pluralLabel: 'Settings',
  icon: 'settings',
  color: 'orange',
  description: 'What holds for the whole company: the day through which time is closed, and when an estimate is old',

  ownership: 'org',
  sharingModel: 'public_read_write',
  nameField: 'name',
  highlightFields: ['closed_through', 'estimate_old_after'],
  actionLayout: { record: { pinned: ['close_time', 'open_time_again'] } },

  fieldGroups: [
    { key: 'basic', label: 'Settings', icon: 'settings' },
  ],

  fields: {
    name: Field.text({ label: 'Name', group: 'basic', readonly: true, maxLength: 50 }),

    closed_through: Field.date({
      label: 'Time Is Closed Through',
      group: 'basic',
      readonly: true,
      trackHistory: true,
      description: 'Up to and including this day no hours or expenses are added, changed, moved or deleted. What was entered before can still be submitted, approved or rejected. A project accountant changes it with Close Time and Open Time Again.',
    }),

    estimate_old_after: Field.number({
      label: 'Estimate Old After (Days)',
      group: 'basic',
      required: true,
      scale: 0,
      min: 1,
      max: 365,
      defaultValue: 14,
      trackHistory: true,
      description: 'When the hours left of a job were entered more days ago than this, and hours were added since, the job says Out of Date. Another number holds from the next booking on a job, or the next night.',
    }),
  },

  indexes: [
    { fields: ['name'], unique: 'organization' },
  ],

  enable: {
    trackHistory: true,
    clone: false,
    apiEnabled: true,
    apiMethods: ['get', 'list', 'update'],
  },
});
