// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { cel } from '@objectstack/spec';
import { defineSeed } from '@objectstack/spec/data';
import { Contact } from '../objects/contact.object.js';
import { Customer } from '../objects/customer.object.js';
import { Project } from '../objects/project.object.js';
import { RateCard } from '../objects/rate_card.object.js';

/**
 * Sample rows with made-up companies. A new installation has no user but its administrator, so these projects have no manager yet,
 * and none is Active. `pnpm dev` has demo accounts, and loads a company at work in their place (`company.seed.ts`). So does no
 * server that runs with NODE_ENV=development: an installation there brings the customers and rate cards alone.
 */
export const customers = defineSeed(Customer, {
  mode: 'ignore',
  externalId: 'name',
  records: [
    { name: 'Northwind Health', status: 'active', industry: 'Healthcare', website: 'https://northwind-health.example' },
    { name: 'Alder Logistics', status: 'active', industry: 'Logistics', website: 'https://alder-logistics.example' },
    { name: 'Brightwater Energy', status: 'active', industry: 'Energy', website: 'https://brightwater-energy.example' },
  ],
});

export const contacts = defineSeed(Contact, {
  mode: 'ignore',
  externalId: 'email',
  records: [
    { name: 'Dana Whitfield', psa_customer: 'Northwind Health', job_title: 'Head of Operations', email: 'dana@northwind-health.example' },
    { name: 'Luis Ortega', psa_customer: 'Alder Logistics', job_title: 'IT Director', email: 'luis@alder-logistics.example' },
    { name: 'Mina Park', psa_customer: 'Brightwater Energy', job_title: 'Programme Manager', email: 'mina@brightwater-energy.example' },
  ],
});

export const rateCards = defineSeed(RateCard, {
  mode: 'ignore',
  externalId: 'name',
  records: [
    { name: 'Junior Consultant', seniority: 'junior', unit: 'hour', cost_rate: 45, bill_rate: 90, is_internal: false },
    { name: 'Consultant', seniority: 'intermediate', unit: 'hour', cost_rate: 65, bill_rate: 130, is_internal: false },
    { name: 'Senior Consultant', seniority: 'senior', unit: 'hour', cost_rate: 85, bill_rate: 170, is_internal: false },
    { name: 'Lead Architect', seniority: 'lead', unit: 'day', cost_rate: 880, bill_rate: 1600, is_internal: false },
    { name: 'Internal Delivery', seniority: 'intermediate', unit: 'hour', cost_rate: 65, bill_rate: 0, is_internal: true },
  ],
});

export const projects = defineSeed(Project, {
  env: ['prod', 'test'],
  mode: 'ignore',
  externalId: 'name',
  records: [
    {
      name: 'Clinic Operations Pilot', kind: 'delivery', billing_type: 'fixed_fee', status: 'draft', psa_customer: 'Northwind Health',
      description: 'Three sites in eight weeks, with a go-live review at the end.',
      planned_start: cel`daysFromNow(7)`, planned_end: cel`daysFromNow(63)`, planned_revenue: 120000,
    },
    {
      name: 'Regional Hub Rollout', kind: 'delivery', billing_type: 'time_and_materials', status: 'draft', psa_customer: 'Alder Logistics',
      description: 'Four regional hubs, billed monthly on approved hours.',
      planned_start: cel`daysFromNow(14)`, planned_end: cel`daysFromNow(119)`, planned_revenue: 260000,
    },
    {
      name: 'Metering Platform Scoping', kind: 'presales', billing_type: 'non_billable', status: 'draft', psa_customer: 'Brightwater Energy',
      description: 'Solution design, a phased plan and the effort estimate.',
      planned_start: cel`daysFromNow(3)`, planned_end: cel`daysFromNow(24)`,
    },
    {
      name: 'Delivery Practice Enablement', kind: 'internal', billing_type: 'non_billable', status: 'draft',
      description: 'Internal time on templates and training.',
      planned_start: cel`daysFromNow(10)`, planned_end: cel`daysFromNow(70)`,
    },
  ],
});
