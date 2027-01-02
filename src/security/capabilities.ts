// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineCapability } from '@objectstack/spec';

/**
 * Who sees money. Each money field asks for one of these on the object itself, so that a record shows it only
 * to whoever holds a position that opens it. The permission sets hand them out in `permission-sets.ts`.
 */
export const SeePrice = defineCapability({
  name: 'psa.see_price',
  label: 'See Prices',
  description: 'Needed to see what the customer pays (bill rates, amounts to bill and contract values), beside a permission set that opens those fields. The positions Project Manager, Project Director and Project Accountant give both.',
  scope: 'org',
});
/** Not the mark *Sees Cost* of a person (`psa_person.sees_cost`): who carries the mark does not hold this by it. */
export const SeePeopleCost = defineCapability({
  name: 'psa.see_people_cost',
  label: 'See What People Cost',
  description: 'Needed to see what people cost (cost rates, and the cost of hours and timesheets), beside a permission set that opens those fields. The position Project Accountant gives both. Sees Cost on a person is something else: ticking that does not give this.',
  scope: 'org',
});
/** The cost and the margin of a project. Which projects is decided by who manages them, and by the mark *Sees Cost* of a person. */
export const SeeProjectCost = defineCapability({
  name: 'psa.see_project_cost',
  label: 'See Cost and Margin of Projects',
  description: 'Needed to see the cost and the margin of a project, beside a permission set that opens those fields. The positions Project Manager, Project Director and Project Accountant give both. Except for a project accountant, a person also needs Sees Cost, and a project manager sees only the projects that they manage.',
  scope: 'org',
});
/** What people paid for a project. Everybody with a position enters expenses; whose they read is decided by `expenses.rights.ts`. */
export const SeeExpenses = defineCapability({
  name: 'psa.see_expenses',
  label: 'See Amounts of Expenses',
  description: 'Needed to enter and to see the amount of an expense, beside a permission set that opens that field. Each of the four positions gives both. Whose expenses somebody sees is decided by the position and by who manages the project.',
  scope: 'org',
});
/** Asked for by the actions that close time and open it again. An administrator holds it with the position too, and not by being one. */
export const CloseTime = defineCapability({
  name: 'psa.close_time',
  label: 'Close Time',
  description: 'Needed to close time through a day, and to open it again. The position Project Accountant gives it.',
  scope: 'org',
});
/** Asked for by the rows of My Week, of which everybody reads their own alone. An administrator holds it with a position too, and not by being one. */
export const FillInWeek = defineCapability({
  name: 'psa.fill_in_week',
  label: 'Fill In My Week',
  description: 'Needed to see and to fill in the rows of one\'s own week. Each of the four positions gives it. Nobody reads the rows of somebody else.',
  scope: 'org',
});
