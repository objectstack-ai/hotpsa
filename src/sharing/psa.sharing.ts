// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import { P } from '@objectstack/spec';

/**
 * Who reaches a private project or timesheet: the people the record itself names.
 */
export const ProjectTeamReadSharingRule = {
  name: 'project_team_read',
  label: 'Projects — Team',
  object: 'psa_project',
  type: 'criteria' as const,
  condition: P`record.id != ""`,
  accessLevel: 'read' as const,
  sharedWith: { type: 'field' as const, value: 'team_members' },
};

export const ProjectManagerEditSharingRule = {
  name: 'project_manager_edit',
  label: 'Projects — Project Manager',
  object: 'psa_project',
  type: 'criteria' as const,
  condition: P`record.id != ""`,
  accessLevel: 'edit' as const,
  sharedWith: { type: 'field' as const, value: 'project_manager' },
};

export const TimesheetApproverEditSharingRule = {
  name: 'timesheet_approver_edit',
  label: 'Timesheets — Approver',
  object: 'psa_timesheet',
  type: 'criteria' as const,
  condition: P`record.id != ""`,
  accessLevel: 'edit' as const,
  sharedWith: { type: 'field' as const, value: 'approver' },
};

/** The delivery lead edits every project. An edit share never opens delete: a project is closed or cancelled. */
export const DeliveryLeadEditSharingRule = {
  name: 'delivery_lead_edit',
  label: 'Projects — Delivery Lead',
  object: 'psa_project',
  type: 'criteria' as const,
  condition: P`record.id != ""`,
  accessLevel: 'edit' as const,
  sharedWith: { type: 'position' as const, value: 'psa_delivery_lead' },
};
