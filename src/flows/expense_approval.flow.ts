// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { approvalFlow } from './_approval.js';

export const ExpenseApprovalFlow = approvalFlow({
  name: 'expense_approval',
  label: 'Expense Approval',
  description: 'When an expense is submitted: the project manager approves or rejects it from their Inbox, or a project director when it is the project manager\'s own.',
  object: 'psa_expense',
  start: 'Start (expense submitted)',
  review: 'Expense Review',
  leftOut: ['owner_id'],
});
