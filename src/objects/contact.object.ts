// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import { ObjectSchema, Field } from '@objectstack/spec/data';

/** A person at a customer. Not a user: a contact never signs in. */
export const Contact = ObjectSchema.create({
  name: 'psa_contact',
  label: 'Contact',
  pluralLabel: 'Contacts',
  icon: 'contact',
  color: 'blue',
  description: 'A person at a customer',
  sharingModel: 'controlled_by_parent',
  nameField: 'name',
  highlightFields: ['psa_customer', 'job_title', 'email', 'phone'],
  fieldGroups: [{ key: 'basic', label: 'Contact', icon: 'contact' }],
  fields: {
    name: Field.text({ label: 'Name', group: 'basic', required: true, maxLength: 200 }),
    psa_customer: Field.masterDetail('psa_customer', {
      label: 'Customer', group: 'basic', required: true, storage: { notNull: true }, deleteBehavior: 'cascade',
    }),
    job_title: Field.text({ label: 'Job Title', group: 'basic', maxLength: 120 }),
    email: Field.email({ label: 'Email', group: 'basic' }),
    phone: Field.phone({ label: 'Phone', group: 'basic' }),
  },
  indexes: [{ fields: ['psa_customer'] }],
  enable: { apiEnabled: true, apiMethods: ['get', 'list', 'create', 'update', 'delete'] },
});
