// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { ObjectSchema, Field } from '@objectstack/spec/data';

/**
 * One week of one person: whether everything was submitted, or whether there was nothing to book. The list *Not Submitted*
 * and every count of it read this row, and nobody works it out a second time.
 *
 * A row is made on Monday for the week before (`src/logic/check_week.ts`), or earlier by whoever chooses *Nothing to Book*. From then on it
 * follows the hours, the timesheets and People. `person_week.hook.ts` alone works out what it says.
 *
 * Who sees it is asked of the projects at each request and never written here (`TIME_POLICIES` in `src/security/time.rights.ts`): a row is added for
 * everybody in every week, and a project that is handed over would have to change them all.
 */
export const PersonWeek = ObjectSchema.create({
  name: 'psa_person_week',
  label: 'Week of a Person',
  pluralLabel: 'Weeks of People',
  icon: 'calendar-check',
  color: 'orange',
  description: 'Whether somebody submitted all their hours of a week, or had none to book',

  sharingModel: 'private',
  userActions: { edit: false, transfer: false },
  nameField: 'name',
  highlightFields: ['week_start', 'not_submitted', 'all_submitted', 'nothing_to_book'],
  actionLayout: { record: { pinned: ['submit_week', 'nothing_to_book', 'something_to_book'] } },

  fieldGroups: [
    { key: 'basic', label: 'Week', icon: 'calendar-check' },
  ],

  fields: {
    name: Field.text({
      label: 'Name',
      group: 'basic',
      readonly: true,
      maxLength: 255,
      description: 'The name of the person, copied here each time this week is worked out.',
    }),

    person: Field.lookup('sys_user', {
      label: 'Person',
      group: 'basic',
      required: true,
      deleteBehavior: 'restrict',
      description: 'Whose week this is. It cannot be changed later.',
    }),

    week_start: Field.date({
      label: 'Week From',
      group: 'basic',
      required: true,
      description: 'The Monday of the week. Another day is taken as the Monday before it. It cannot be changed later.',
    }),

    not_submitted: Field.boolean({
      label: 'Not Submitted',
      group: 'basic',
      readonly: true,
      defaultValue: false,
      description: 'The person was asked for their hours of this week, and has not submitted everything yet.',
    }),

    all_submitted: Field.boolean({
      label: 'Everything Submitted',
      group: 'basic',
      readonly: true,
      defaultValue: false,
      description: 'There are hours in this week, and all of them are submitted or approved.',
    }),

    nothing_to_book: Field.boolean({
      label: 'Nothing to Book',
      group: 'basic',
      defaultValue: false,
      trackHistory: true,
      description: 'The person did not work in this week. It holds for all projects, and hours booked after all take it away.',
    }),

    nothing_set_by: Field.lookup('sys_user', {
      label: 'Nothing to Book Set By',
      group: 'basic',
      readonly: true,
    }),

    missing_in_people: Field.boolean({
      label: 'Missing in People',
      group: 'basic',
      readonly: true,
      defaultValue: false,
      description: 'The person is staffed on a project, but nobody added them to People yet.',
    }),

    checked_at: Field.datetime({
      label: 'Checked At',
      group: 'basic',
      readonly: true,
      description: 'When the hours of this week were asked for. Empty for a week that is not over, or in which the person was on no active project.',
    }),

    reminded_at: Field.datetime({
      label: 'Reminded At',
      group: 'basic',
      readonly: true,
    }),
  },

  indexes: [
    { fields: ['person', 'week_start'], unique: 'organization' },
    { fields: ['week_start'] },
    { fields: ['not_submitted'] },
  ],

  enable: {
    trackHistory: true,
    clone: false,
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update'],
  },
});
