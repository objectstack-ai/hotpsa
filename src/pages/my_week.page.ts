// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P } from '@objectstack/spec';
import { definePage } from '@objectstack/spec/ui';

/** ⛔ The page reads `person` with its record, so the id is one step further. An action reads `owner_id`, which is the same person. */
const MINE = P`record.person.id == current_user.id`;
const OF_SOMEBODY = P`record.person.id != current_user.id`;
const LOCKED = P`record.status == "submitted" || record.status == "approved"`;
const ENTRY_LOCKED = P`record.timesheet_status == "submitted" || record.timesheet_status == "approved"`;
const never = P`true`;
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

/** A grid of eleven columns is no use on a phone: there a row is a card, and opens as a form (`week_row.page.ts`). ⛔ On the section: the grid itself takes no style. */
const ON_A_COMPUTER = { large: { display: 'block' }, small: { display: 'none' } };
const ON_A_PHONE = { large: { display: 'none' }, small: { display: 'block' } };

/**
 * My Week: the week of one person, where they type its hours. The rows are copies of the time entries (`week_row.object.ts`), and the notes are the
 * entries themselves, so each list has its own *Save*. Whoever else may open the week sees what it says, and no hours.
 *
 * ⛔ `computed` on a column that nobody types in: it is drawn as text, which wraps. As a cell that is only read-only a long name is cut off.
 */
export const MyWeekPage = definePage({
  name: 'my_week',
  label: 'My Week',
  type: 'record',
  object: 'psa_person_week',
  kind: 'slotted',
  isDefault: true,
  slots: {
    discussion: [],
    // The reminder shows this page inside the Inbox, and tells the person to choose *Nothing to Book*: on a phone that is the second button.
    header: [{ type: 'page:header', properties: { placedActions: true, mobileMaxVisible: 2 } }],
    highlights: [{ type: 'record:highlights', properties: { fields: ['week_start', 'all_submitted', 'nothing_to_book'] } }],
    details: [
      // ⛔ Not `object-metric`: without a row it says 0, and this says nothing.
      { type: 'element:text', id: 'weekly_hours_label', visibleWhen: MINE, properties: { content: 'Hours a Week', variant: 'caption' } },
      {
        type: 'element:number',
        id: 'weekly_hours',
        visibleWhen: MINE,
        dataSource: { object: 'psa_week_row', filter: [{ field: 'psa_person_week', operator: 'equals', value: '{record_id}' }] },
        properties: { field: 'weekly_hours', aggregate: 'max' },
      },
      {
        type: 'element:text',
        id: 'whose_rows',
        visibleWhen: MINE,
        properties: { content: 'Each job you are on has a row. Is one missing, or are there none? Ask the project manager to put you on the job.' },
      },
      {
        type: 'page:section',
        id: 'hours',
        responsiveStyles: ON_A_COMPUTER,
        visibleWhen: MINE,
        properties: {
          children: [{
            type: 'record:line_items',
            id: 'hours_rows',
            properties: {
              title: 'Hours', childObject: 'psa_week_row', relationshipField: 'psa_person_week', amountField: 'total',
              columns: [
                { name: 'name', computed: true, width: 180 },
                ...DAYS.map((name) => ({ name, width: 52, readonlyWhen: LOCKED })),
                { name: 'total', computed: true, width: 72 },
                { name: 'status', width: 96, readonlyWhen: never },
                { name: 'reason', computed: true },
              ],
              sort: [{ field: 'name', order: 'asc' }],
            },
          }],
        },
      },
      {
        type: 'page:section',
        id: 'hours_on_a_phone',
        responsiveStyles: ON_A_PHONE,
        visibleWhen: MINE,
        properties: {
          children: [{
            type: 'record:related_list',
            id: 'hours_cards',
            properties: {
              title: 'Hours', objectName: 'psa_week_row', relationshipField: 'psa_person_week', columns: ['name', 'total', 'status', 'reason'],
              sort: [{ field: 'name', order: 'asc' }], limit: 100, showViewAll: false,
            },
          }],
        },
      },
      { type: 'element:text', id: 'who_reads_notes', visibleWhen: MINE, properties: { content: 'What you did. The customer may read this on the list of billed hours.' } },
      {
        type: 'page:section',
        id: 'notes',
        responsiveStyles: ON_A_COMPUTER,
        visibleWhen: MINE,
        properties: {
          children: [{
            type: 'record:line_items',
            id: 'notes_rows',
            properties: {
              // ⛔ `minRows`: an entry is deleted by emptying its cell above. The block has no key that takes the button away, and this switches it off.
              title: 'Notes', childObject: 'psa_time_entry', relationshipField: 'psa_person_week', minRows: 500,
              columns: [
                { name: 'entry_date', computed: true, width: 110 },
                { name: 'job_line', computed: true, width: 220 },
                { name: 'hours', computed: true, width: 76 },
                { name: 'notes', readonlyWhen: ENTRY_LOCKED },
                { name: 'not_billable', width: 110, readonlyWhen: ENTRY_LOCKED },
              ],
              sort: [{ field: 'entry_date', order: 'asc' }],
            },
          }],
        },
      },
      {
        type: 'page:section',
        id: 'notes_on_a_phone',
        responsiveStyles: ON_A_PHONE,
        visibleWhen: MINE,
        properties: {
          children: [{
            type: 'record:related_list',
            id: 'notes_cards',
            properties: {
              title: 'Notes', objectName: 'psa_time_entry', relationshipField: 'psa_person_week', columns: ['entry_date', 'job_line', 'hours', 'notes', 'not_billable'],
              sort: [{ field: 'entry_date', order: 'asc' }], limit: 100, showViewAll: false,
            },
          }],
        },
      },
      {
        type: 'record:details',
        visibleWhen: OF_SOMEBODY,
        properties: { sections: [{ name: 'state', label: 'State', fields: ['person', 'not_submitted', 'missing_in_people', 'nothing_set_by', 'checked_at', 'reminded_at'] }] },
      },
      { type: 'record:activity', visibleWhen: OF_SOMEBODY, properties: {} },
    ],
  },
});
