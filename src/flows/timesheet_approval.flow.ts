// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
type Flow = Automation.Flow;
type FlowNode = Flow['nodes'][number];
type FlowEdge = Flow['edges'][number];

/**
 * Timesheet approval: the project manager stamped as approver decides from the Inbox.
 *
 * The flow writes the status itself after the decision. Nobody approves their own hours or
 * those they entered for somebody else: then the delivery leads are asked, and with none of
 * them left an administrator. A recall returns it to Draft.
 *
 * PLATFORM-GAP objectstack-ai/objectstack#47724: an app cannot hand a waiting request to
 * somebody else, so after a change of manager it stays with the old one until it is recalled or reassigned.
 * PLATFORM-GAP objectstack-ai/objectstack#47725: a delivery lead cannot decide a request
 * without being asked, so they decide only those that come to them.
 */
const RECALLED = {
  approver_review: P`has(vars.approver_review) && has(vars.approver_review.decision) && vars.approver_review.decision == "recall"`,
};
const NOT_RECALLED = {
  approver_review: P`!has(vars.approver_review) || !has(vars.approver_review.decision) || vars.approver_review.decision != "recall"`,
};

/**
 * PLATFORM-GAP objectstack-ai/objectstack#47837: `previous` can be out of date when two changes of one
 * record overlap. `timesheet_turn.hook.ts` lets people change a timesheet one after the other.
 */
const SUBMITTED_NOW = P`has(record.status) && record.status == "submitted"
  && (!has(previous.status) || previous.status != "submitted")`;

const setStatus = (object: string, id: string, label: string, status: string): FlowNode => ({
  id,
  type: 'update_record',
  label,
  config: { objectName: object, filter: { id: cel`record.id` }, fields: { status } },
});

const approverReview = (label: string): FlowNode => ({
  id: 'approver_review',
  type: 'approval',
  label,
  config: {
    restorePriorValues: false,
    approvers: [{ type: 'field', value: 'approver' }],
    excludeSubmitter: true,
    excludeUsersInFields: ['owner_id', 'entered_by'],
    // With no delivery lead left either, the platform asks the administrators.
    onEmptyApprovers: 'fallback',
    fallbackApprovers: [{ type: 'position', value: 'psa_delivery_lead' }],
    behavior: 'first_response',
    lockRecord: true,
  },
});

const closing = (object: string): FlowNode[] => [
  setStatus(object, 'mark_approved', 'Mark Approved', 'approved'),
  setStatus(object, 'mark_rejected', 'Mark Rejected', 'rejected'),
  setStatus(object, 'back_to_draft', 'Back to Draft (recalled)', 'draft'),
  { id: 'end', type: 'end', label: 'End' },
];

const rejectEdges = (node: keyof typeof RECALLED, prefix: string): FlowEdge[] => [
  { id: `${prefix}_reject`, source: node, target: 'mark_rejected', type: 'conditional', label: 'reject', condition: NOT_RECALLED[node] },
  { id: `${prefix}_recall`, source: node, target: 'back_to_draft', type: 'conditional', label: 'reject', condition: RECALLED[node] },
];

const closingEdges: FlowEdge[] = [
  { id: 'e_approved_end', source: 'mark_approved', target: 'end', type: 'default' },
  { id: 'e_rejected_end', source: 'mark_rejected', target: 'end', type: 'default' },
  { id: 'e_draft_end', source: 'back_to_draft', target: 'end', type: 'default' },
];

export const TimesheetApprovalFlow: Flow = {
  name: 'timesheet_approval',
  label: 'Timesheet Approval',
  description: 'When a timesheet is submitted: the project manager approves or rejects it from their Inbox, or a project director when it is the project manager\'s own.',
  type: 'record_change',
  status: 'active',
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (timesheet submitted)',
      config: { objectName: 'psa_timesheet', triggerType: 'record-after-write', condition: SUBMITTED_NOW },
    },
    approverReview('Timesheet Review'),
    ...closing('psa_timesheet'),
  ],
  edges: [
    { id: 'e_start', source: 'start', target: 'approver_review', type: 'default' },
    { id: 'e_approve', source: 'approver_review', target: 'mark_approved', type: 'default', label: 'approve' },
    ...rejectEdges('approver_review', 'e_approver'),
    ...closingEdges,
  ],
};
