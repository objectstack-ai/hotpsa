// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { sentBackFlow } from './_sent_back.js';

export const ExpenseSentBackFlow = sentBackFlow({
  name: 'expense_sent_back',
  label: 'Expense Sent Back',
  description: 'When an approved expense is sent back: tells the person who paid, with the reason.',
  object: 'psa_expense',
  start: 'Start (expense sent back)',
  title: 'Your expense was sent back: {{ record.name }}',
});
