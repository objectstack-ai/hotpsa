// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { P } from '@objectstack/spec';
import { SUBMISSION_STATUS_OPTIONS } from './_options.js';
import { SeeExpenses } from '../security/capabilities.js';

/**
 * What one person paid for a project: approved, closed, sent back and kept from deletion as hours are (rules 7, 8, 9 and 12 of
 * `docs/phases/02/design.md`). It counts in no margin yet.
 *
 * It is always that of whoever enters it. Who else reads it is asked of the projects at each request (`EXPENSE_POLICIES` in
 * `src/security/expenses.rights.ts`): whoever manages the project today. So a project that is handed over changes none of its expenses.
 *
 * Its rules are in `expense.hook.ts`.
 */
export const Expense = ObjectSchema.create({
  name: 'psa_expense',
  label: 'Expense',
  pluralLabel: 'Expenses',
  icon: 'receipt',
  color: 'green',
  actionLayout: { record: { pinned: ['submit_expense', 'send_back_expense'] } },
  description: 'What one person paid for a project, submitted and approved by itself',

  sharingModel: 'private',
  // Without the amount, which an administrator without a position does not see, no expense can be entered.
  userActions: {
    transfer: false,
    create: { visibleWhen: P`current_user.hasCapability('psa.see_expenses')` },
    import: { visibleWhen: P`current_user.hasCapability('psa.see_expenses')` },
  },
  nameField: 'name',
  highlightFields: ['psa_project', 'expense_date', 'amount', 'status'],

  fieldGroups: [
    { key: 'basic', label: 'Expense', icon: 'receipt' },
    { key: 'approval', label: 'Approval', icon: 'clipboard-check' },
  ],

  fields: {
    owner_id: Field.lookup('sys_user', {
      label: 'Person',
      group: 'approval',
      system: true,
      readonly: true,
      description: 'Who paid. An expense stays with whoever entered it.',
    }),

    name: Field.text({
      label: 'What For',
      group: 'basic',
      required: true,
      maxLength: 200,
      trackHistory: true,
      description: 'For example "Train to the kick-off in Hamburg".',
    }),

    psa_project: Field.lookup('psa_project', {
      label: 'Project',
      group: 'basic',
      required: true,
      deleteBehavior: 'restrict',
      trackHistory: true,
    }),

    expense_date: Field.date({
      label: 'Date',
      group: 'basic',
      required: true,
      trackHistory: true,
      description: 'The day on which it was paid.',
    }),

    amount: Field.currency({
      label: 'Amount',
      group: 'basic',
      requiredPermissions: [SeeExpenses.name],
      required: true,
      min: 0.01,
      trackHistory: true,
    }),

    is_rebilled: Field.boolean({
      label: 'Rebilled',
      group: 'basic',
      defaultValue: false,
      trackHistory: true,
      description: 'The customer pays it back at cost.',
    }),

    status: Field.select({
      label: 'Status',
      group: 'approval',
      requiredWhen: P`true`, // `required` and `showOnCreate: false` do not go together
      showOnCreate: false,
      trackHistory: true,
      options: SUBMISSION_STATUS_OPTIONS.map((o) => (o.value === 'draft' ? { ...o, default: true } : o)),
    }),

    approver: Field.lookup('sys_user', {
      label: 'Approver',
      group: 'approval',
      readonly: true,
      showOnCreate: false,
      description: 'The project manager when it was submitted. Empty when a project director is asked instead. If the project has another manager since, recall the expense from its approval and submit it again: it then goes to the new one, or to a project director when that is you.',
    }),

    sent_back_reason: Field.textarea({
      label: 'Why It Was Sent Back',
      group: 'approval',
      readonly: true,
      showOnCreate: false,
      trackHistory: true,
      maxLength: 1000,
      description: 'Written by who sent the approved expense back. Empty again once it is submitted.',
    }),
  },

  validations: [
    {
      name: 'expense_status_progression',
      type: 'state_machine',
      severity: 'error',
      message: 'This status change is not allowed. An expense moves Draft → Submitted → Approved or Rejected. A rejected one is corrected and submitted again, and an approved one that is sent back is a draft again.',
      field: 'status',
      initialStates: ['draft', 'submitted'],
      transitions: {
        draft: ['submitted'],
        submitted: ['approved', 'rejected', 'draft'],
        approved: ['draft'], // through Send Back alone: `expense.hook.ts`
        rejected: ['draft', 'submitted'],
      },
    },
  ],

  indexes: [
    { fields: ['owner_id'] },
    { fields: ['psa_project', 'status'] },
    { fields: ['approver'] },
    { fields: ['expense_date'] },
  ],

  enable: {
    trackHistory: true,
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update', 'delete'],
  },
});
