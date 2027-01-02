// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineView } from '@objectstack/spec/ui';

const data = { provider: 'object' as const, object: 'psa_expense' };
const SUM = { width: 120, align: 'right' as const, summary: 'sum' as const };

/** Expenses: all that somebody reads, their own, those that wait for them, and what is not approved yet before time is closed. */
export const ExpenseViews = defineView({
  list: {
    type: 'grid',
    name: 'all_expenses',
    label: 'All Expenses',
    data,
    columns: [
      { field: 'expense_date', width: 120, sortable: true },
      { field: 'name', width: 280, link: true, pinned: 'left' },
      { field: 'owner_id', width: 160 },
      { field: 'psa_project', width: 220 },
      { field: 'amount', ...SUM },
      { field: 'is_rebilled', width: 100, align: 'center' },
      { field: 'status', width: 110 },
      { field: 'approver', width: 160 },
    ],
    sort: [{ field: 'expense_date', order: 'desc' }],
    pagination: { pageSize: 50 },
  },

  listViews: {
    my_expenses: {
      name: 'my_expenses',
      type: 'grid',
      label: 'My Expenses',
      data,
      columns: [
        { field: 'name', width: 280, link: true, pinned: 'left' },
        { field: 'expense_date', width: 120, sortable: true },
        { field: 'psa_project', width: 220 },
        { field: 'amount', ...SUM },
        { field: 'is_rebilled', width: 100, align: 'center' },
        { field: 'status', width: 110 },
      ],
      filter: [{ field: 'owner_id', operator: 'equals', value: '{current_user_id}' }],
      sort: [{ field: 'expense_date', order: 'desc' }],
      selection: { type: 'multiple' },
      bulkActionDefs: [
        {
          name: 'submit_expenses',
          label: 'Submit',
          icon: 'send',
          variant: 'primary',
          operation: 'update',
          patch: { status: 'submitted' },
          confirmText: 'Submit {{count}} expense(s) for approval? Each goes to the manager of its project, and a project manager\'s own to the project directors.',
        },
      ],
      emptyState: { title: 'No expenses yet', message: 'Choose New, and enter what you paid for a project. Then tick it here and submit it.' },
    },

    expenses_to_approve: {
      name: 'expenses_to_approve',
      type: 'grid',
      label: 'Expenses to Approve',
      data,
      columns: [
        { field: 'name', width: 280, link: true, pinned: 'left' },
        { field: 'owner_id', width: 160 },
        { field: 'psa_project', width: 220 },
        { field: 'expense_date', width: 120 },
        { field: 'amount', ...SUM },
        { field: 'is_rebilled', width: 100, align: 'center' },
      ],
      filter: [
        { field: 'approver', operator: 'equals', value: '{current_user_id}' },
        { field: 'status', operator: 'equals', value: 'submitted' },
      ],
      sort: [{ field: 'expense_date', order: 'asc' }],
      emptyState: {
        title: 'Nothing waiting for your approval here',
        message: 'Some approvals appear only in your Inbox. Look there too.',
      },
    },

    expenses_not_approved: {
      name: 'expenses_not_approved',
      type: 'grid',
      label: 'Not Approved Yet',
      data,
      columns: [
        { field: 'expense_date', width: 120, sortable: true },
        { field: 'name', width: 280, link: true, pinned: 'left' },
        { field: 'owner_id', width: 160 },
        { field: 'psa_project', width: 220 },
        { field: 'amount', ...SUM },
        { field: 'status', width: 110 },
      ],
      filter: [{ field: 'status', operator: 'not_equals', value: 'approved' }],
      sort: [{ field: 'expense_date', order: 'asc' }],
    },
  },
});
