// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P } from '@objectstack/spec';

/**
 * Who can be asked to decide a timesheet or an expense: whoever manages the project, a delivery lead when it is that person's own or nobody manages
 * the project, and an administrator when no delivery lead is left.
 * It keeps a menu entry out of the way of the others and protects nothing: what they may read is `src/security`.
 */
export const CAN_BE_APPROVER = P`current_user.positions.exists(p, p in
  ["psa_project_manager", "psa_delivery_lead", "platform_admin", "org_owner", "org_admin"])`;
