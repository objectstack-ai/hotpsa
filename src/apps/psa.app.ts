// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { App } from '@objectstack/spec/ui';
import { CustomersMenu } from './customers.menu.js';
import { ExpensesMenu } from './expenses.menu.js';
import { PeopleMenu } from './people.menu.js';
import { ProjectsMenu } from './projects.menu.js';
import { RatesMenu } from './rates.menu.js';
import { TimeMenu } from './time.menu.js';

/** The app and its menu. Each group of the menu is a `*.menu.ts` file beside this one. */
export const PsaApp = App.create({
  name: 'psa',
  label: 'Projects & Time',
  description: 'Customers, projects, the people staffed on them, their time and expenses, and the margin that results',
  icon: 'briefcase',
  branding: { primaryColor: '#0F766E' },
  navigation: [ProjectsMenu, TimeMenu, ExpensesMenu, CustomersMenu, PeopleMenu, RatesMenu],
});
