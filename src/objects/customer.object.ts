// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import { ObjectSchema, Field } from '@objectstack/spec/data';

/** A company the delivery team works for. HotPSA keeps its own short customer list, so it needs no CRM. */
export const Customer = ObjectSchema.create({
  name: 'psa_customer',
  label: 'Customer',
  pluralLabel: 'Customers',
  icon: 'building',
  color: 'blue',
  description: 'A company the delivery team works for',
  sharingModel: 'public_read',
  nameField: 'name',
  highlightFields: ['status', 'industry', 'website', 'owner_id'],
  fieldGroups: [
    { key: 'basic', label: 'Customer', icon: 'building' },
    { key: 'details', label: 'Details', icon: 'info' },
  ],
  relatedLists: [
    { list: 'psa_project', columns: ['project_number', 'name', 'kind', 'status', 'planned_end', 'project_manager'] },
    { list: 'psa_contact', columns: ['name', 'job_title', 'email', 'phone'] },
    '*',
  ],
  fields: {
    owner_id: Field.lookup('sys_user', { label: 'Owner', group: 'basic', system: true, readonly: false }),
    name: Field.text({ label: 'Name', group: 'basic', required: true, maxLength: 200 }),
    status: Field.select({
      label: 'Status',
      group: 'basic',
      required: true,
      options: [
        { label: 'Active', value: 'active', color: '#16A34A', default: true },
        { label: 'Inactive', value: 'inactive', color: '#64748B' },
      ],
    }),
    industry: Field.text({ label: 'Industry', group: 'details', maxLength: 120 }),
    website: Field.url({ label: 'Website', group: 'details' }),
    billing_address: Field.textarea({ label: 'Billing Address', group: 'details' }),
    notes: Field.textarea({ label: 'Notes', group: 'details' }),
  },
  indexes: [{ fields: ['name'] }, { fields: ['status'] }],
  enable: { trackHistory: true, files: true, apiEnabled: true, apiMethods: ['get', 'list', 'create', 'update', 'delete'] },
});
