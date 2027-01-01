// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

/**
 * The option lists the HotPSA objects share.
 */
export const PROJECT_KIND_OPTIONS = [
  { label: 'Presales', value: 'presales', color: '#7C3AED' },
  { label: 'Delivery', value: 'delivery', color: '#0D9488' },
  { label: 'Internal', value: 'internal', color: '#64748B' },
];

export const PROJECT_BILLING_TYPE_OPTIONS = [
  { label: 'Fixed Fee', value: 'fixed_fee' },
  { label: 'Time and Materials', value: 'time_and_materials' },
  { label: 'Retainer', value: 'retainer' },
  { label: 'Non-billable', value: 'non_billable' },
];

export const PROJECT_STATUS_OPTIONS = [
  { label: 'Draft', value: 'draft', color: '#94A3B8', kind: 'open' as const },
  { label: 'Active', value: 'active', color: '#16A34A', kind: 'open' as const },
  { label: 'On Hold', value: 'on_hold', color: '#EA580C', kind: 'open' as const },
  { label: 'Completed', value: 'completed', color: '#0D9488', kind: 'won' as const },
  { label: 'Closed', value: 'closed', color: '#475569', kind: 'won' as const },
  { label: 'Cancelled', value: 'cancelled', color: '#666666', kind: 'lost' as const },
];

export const PROJECT_RESPONSIBILITY_OPTIONS = [
  { label: 'Project Manager', value: 'project_manager' },
  { label: 'Project Director', value: 'project_director' },
  { label: 'Account Manager', value: 'account_manager' },
  { label: 'Architect', value: 'architect' },
  { label: 'Consultant', value: 'consultant' },
  { label: 'Quality Assurance', value: 'quality_assurance' },
  { label: 'Finance Partner', value: 'finance_partner' },
  { label: 'Subcontractor', value: 'subcontractor' },
];

export const RATE_CARD_SENIORITY_OPTIONS = [
  { label: 'Junior', value: 'junior' },
  { label: 'Intermediate', value: 'intermediate' },
  { label: 'Senior', value: 'senior' },
  { label: 'Lead', value: 'lead' },
  { label: 'Principal', value: 'principal' },
];

export const RATE_CARD_UNIT_OPTIONS = [
  { label: 'Per Hour', value: 'hour' },
  { label: 'Per Day', value: 'day' },
];

export const SUBMISSION_STATUS_OPTIONS = [
  { label: 'Draft', value: 'draft', color: '#94A3B8', kind: 'open' as const },
  { label: 'Submitted', value: 'submitted', color: '#F59E0B', kind: 'open' as const },
  { label: 'Approved', value: 'approved', color: '#16A34A', kind: 'won' as const },
  { label: 'Rejected', value: 'rejected', color: '#DC2626', kind: 'lost' as const },
];

export const HOURS_PER_DAY = 8;

