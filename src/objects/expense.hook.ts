// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook } from '@objectstack/spec/data';
import { changeExpense, newExpenses, newExpensesOnOpenDays, reachProject, restoredExpense } from '../logic/expense.js';

/**
 * The rules of an expense. What they do is in `src/logic/expense.ts`.
 *
 * ⛔ The order of turns is that of `time_entry_closed_day.hook.ts`, with the expense in the place of a timesheet: first the expense, then the
 * projects, of several the smaller id first, and the settings last. Nobody holds an expense and a timesheet in one change.
 */
const CLOSED_DAY = {
  message: 'Time is closed through {{closed}}, so expenses of {{day}} can no longer be added, changed, moved or deleted. Enter them on a later day, or ask a project accountant to open that day again.',
};
const CLOSED = { RECORD_LOCKED: { ...CLOSED_DAY, status: 409, params: ['closed', 'day'], reasons: { closed_day: CLOSED_DAY } } };
const TAKES_NO_NEW = { message: '{{project}} is Closed or Cancelled, so it takes no new expenses. Choose an open project.' };

/** As the caller, who finds only the projects that they reach. */
const expenseProject: Hook = {
  name: 'expense_project',
  object: 'psa_expense',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 30,
  refusals: {
    FORBIDDEN: {
      message: 'You are not on this project. Ask its project manager to add you, or choose another one.',
      status: 403,
      reasons: { project: { message: 'You are not on this project. Ask its project manager to add you, or choose another one.' } },
    },
  },
  description: 'Take expenses only on a project that the person reaches.',
  handler: reachProject,
  capabilities: ['api.read'],
};

const expenseNew: Hook = {
  name: 'expense_new',
  object: 'psa_expense',
  events: ['beforeInsert'],
  batch: true,
  priority: 40,
  runAs: 'system',
  refusals: {
    FORBIDDEN: {
      message: 'An expense is entered by the person who paid. Ask them to enter it.',
      status: 403,
      reasons: { theirs: { message: 'An expense is entered by the person who paid. Ask them to enter it.' } },
    },
    RECORD_LOCKED: { ...TAKES_NO_NEW, status: 409, params: ['project'], reasons: { takes_no_new: TAKES_NO_NEW } },
  },
  description: 'Leave a new expense with whoever enters it, round its amount to the cent, name the project manager as its approver when it is submitted at once, and take none onto a Closed or Cancelled project.',
  handler: newExpenses,
  capabilities: ['api.read', 'api.write'], // it holds rows
};

const expenseNewClosedDay: Hook = {
  name: 'expense_new_closed_day',
  object: 'psa_expense',
  events: ['afterInsert'],
  batch: true,
  priority: 200,
  runAs: 'system',
  refusals: CLOSED,
  description: 'Take no new expenses up to the day through which time is closed.',
  handler: newExpensesOnOpenDays,
  capabilities: ['api.read', 'api.write'], // it holds rows
};

const expenseRestoredClosedDay: Hook = {
  name: 'expense_restored_closed_day',
  object: 'psa_expense',
  events: ['afterRestore'],
  priority: 200,
  runAs: 'system',
  refusals: CLOSED,
  description: 'Bring no deleted expense back up to the day through which time is closed.',
  handler: restoredExpense,
  capabilities: ['api.read', 'api.write'], // it holds rows
};

const expenseTurn: Hook = {
  name: 'expense_turn',
  object: 'psa_expense',
  events: ['beforeUpdate', 'beforeDelete'],
  priority: 40,
  runAs: 'system',
  refusals: {
    FORBIDDEN: {
      message: 'An expense is changed, submitted and deleted only by the person who paid. Its approver approves or rejects it from their Inbox.',
      status: 403,
      reasons: {
        stays: { message: 'An expense stays with the person who entered it. Delete it, and ask whoever paid to enter it.' },
        decided: { message: 'An expense is approved or rejected by its approver, from their Inbox, once it is submitted.' },
      },
    },
    RECORD_LOCKED: {
      message: 'This expense cannot be changed now.',
      status: 409,
      params: ['project', 'closed', 'day'],
      reasons: {
        waiting: { message: 'This expense has been submitted. To correct it, recall it from its approval. If no approval is waiting, ask an administrator to reject it.' },
        approved: { message: 'This expense has been approved. To correct it, ask the project\'s manager or a project director to choose Send Back on it.' },
        kept_submitted: { message: 'A submitted expense is not deleted. Recall it from its approval, and delete the draft.' },
        kept_approved: { message: 'An approved expense is not deleted. To correct it, ask the project\'s manager or a project director to choose Send Back on it.' },
        takes_no_new: TAKES_NO_NEW,
        no_submit: { message: '{{project}} is Closed or Cancelled, so this expense cannot be submitted. Keep it as a draft, or move it to an open project.' },
        closed_day: CLOSED_DAY,
      },
    },
    CONCURRENT_UPDATE: { message: 'This expense has just been changed somewhere else. Load it again, and repeat your change if it is still needed.', status: 409 },
  },
  description: 'Leave an expense to its person, let one change of it happen at a time, name its approver when it is submitted, and keep it as it is from then on, on a closed day, and from deletion once it is submitted.',
  handler: changeExpense,
  capabilities: ['api.read', 'api.write'], // it holds rows
};

export default [expenseProject, expenseNew, expenseNewClosedDay, expenseRestoredClosedDay, expenseTurn];
