// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook } from '@objectstack/spec/data';
import { followPeople } from '../logic/weeks_follow.js';

/**
 * Who is added to People is no longer marked as missing there, and who becomes inactive leaves the list *Not Submitted*: `person_week.hook.ts`
 * works it out. Who is active has last week, this week and the next at once. As the system, since nobody writes what a week says.
 */
const personPeopleWeek: Hook = {
  name: 'person_people_week',
  object: 'psa_person',
  events: ['afterInsert', 'afterUpdate'],
  priority: 200,
  runAs: 'system',
  description: 'Keep the open weeks of a person in step with People, and make the next ones.',
  handler: followPeople,
  capabilities: ['api.read', 'api.write'],
};

export default personPeopleWeek;
