// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { cel } from '@objectstack/spec';
import { defineSeed } from '@objectstack/spec/data';
import { Contact } from '../objects/contact.object.js';
import { Customer } from '../objects/customer.object.js';
import { Project } from '../objects/project.object.js';
import { ProjectJob } from '../objects/project_job.object.js';
import { RateCard } from '../objects/rate_card.object.js';

/**
 * Sample rows with made-up companies. A new installation has no user but its administrator, so these projects have no manager yet,
 * and none is Active. `pnpm dev` has demo accounts, and loads a company at work in their place (`company.seed.ts`). A server
 * with NODE_ENV=development does not load these projects either.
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
    { name: 'Junior Consultant', cost_rate: 45, bill_rate: 90 },
    { name: 'Consultant', cost_rate: 65, bill_rate: 130 },
    { name: 'Senior Consultant', cost_rate: 85, bill_rate: 170 },
    { name: 'Lead Architect', cost_rate: 110, bill_rate: 200 },
    { name: 'Internal Delivery', cost_rate: 65, bill_rate: 0 },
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

/** The name and the price come from the rate card. Each has an id of its own, because jobs on two projects have the same name. */
export const projectJobs = defineSeed(ProjectJob, {
  env: ['prod', 'test'],
  mode: 'ignore',
  externalId: 'id',
  records: [
    { id: 'sample_clinic_senior', psa_project: 'Clinic Operations Pilot', rate_card: 'Senior Consultant', budget_hours: 320 },
    { id: 'sample_clinic_consultant', psa_project: 'Clinic Operations Pilot', rate_card: 'Consultant', budget_hours: 400 },
    { id: 'sample_hub_architect', psa_project: 'Regional Hub Rollout', rate_card: 'Lead Architect', budget_hours: 500 },
    { id: 'sample_hub_consultant', psa_project: 'Regional Hub Rollout', rate_card: 'Consultant', budget_hours: 1200 },
    { id: 'sample_metering_senior', psa_project: 'Metering Platform Scoping', rate_card: 'Senior Consultant', is_billable: false, budget_hours: 80 },
    { id: 'sample_practice_internal', psa_project: 'Delivery Practice Enablement', rate_card: 'Internal Delivery', is_billable: false, budget_hours: 60 },
  ],
});
