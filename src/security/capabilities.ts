// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineCapability } from '@objectstack/spec';

/**
 * Who sees money. Each money field asks for one of these on the object itself, so that a record shows it only
 * to whoever holds a position that opens it. The permission sets hand them out in `permission-sets.ts`.
 */
export const SeePrice = defineCapability({
  name: 'psa.see_price',
  label: 'See Prices',
  description: 'See what the customer pays: bill rates, amounts to bill and contract values.',
  scope: 'org',
});
/** Not the mark *Sees Cost* of a person (`psa_person.sees_cost`): who carries the mark does not hold this by it. */
export const SeePeopleCost = defineCapability({
  name: 'psa.see_people_cost',
  label: 'See What People Cost',
  description: 'See cost and margin on every record that its holder can open. The position Finance gives it. Sees Cost on a person is something else: ticking that does not give this.',
  scope: 'org',
});
