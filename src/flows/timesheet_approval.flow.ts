// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
type Flow = Automation.Flow;
type FlowNode = Flow['nodes'][number];
type FlowEdge = Flow['edges'][number];

/**
 * Timesheet approval: the project manager stamped as approver decides from the Inbox.
 *
 * The flow writes the status itself after the decision. Nobody approves their own hours:
 * with no one else on the slate an administrator is asked. A recall returns it to Draft.
 */
const RECALLED = {
  approver_review: P`has(vars.approver_review) && has(vars.approver_review.decision) && vars.approver_review.decision == "recall"`,
};
const NOT_RECALLED = {
  approver_review: P`!has(vars.approver_review) || !has(vars.approver_review.decision) || vars.approver_review.decision != "recall"`,
};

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
    onEmptyApprovers: 'admin_rescue',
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
  description: 'When a timesheet is submitted: the project manager stamped as its approver approves or rejects it from their Inbox.',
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
    approverReview('Project Manager Review'),
    ...closing('psa_timesheet'),
  ],
  edges: [
    { id: 'e_start', source: 'start', target: 'approver_review', type: 'default' },
    { id: 'e_approve', source: 'approver_review', target: 'mark_approved', type: 'default', label: 'approve' },
    ...rejectEdges('approver_review', 'e_approver'),
    ...closingEdges,
  ],
};
