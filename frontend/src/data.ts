export type Role = 'HR' | 'IT' | 'MANAGER' | 'EMPLOYEE';
export type Status = 'REQUESTED' | 'PENDING_IT_CHECK' | 'ON_HOLD_HARDWARE' | 'ACCOUNT_PROVISIONED' | 'ACTIVE' | 'REJECTED' | 'OFFBOARDING_INITIATED' | 'MAILBOX_MONITORING' | 'REMINDER_SENT' | 'CLOSED';
export type Action = 'hardware-check' | 'reject' | 'resolve-hardware' | 'activate' | 'offboard' | 'simulate-departure' | 'simulate-reminder' | 'confirm-closure';
export interface PendingAction { role: Role; action: Action; assigned_user_id: number | null; can_execute: boolean; }
export interface User {
  id: number; full_name: string; email: string; role: Role; status: Status;
  department: string | null; country: string | null; timezone: string; preferred_language: 'FR' | 'EN';
  manager_id: number | null; start_date: string | null; departure_date: string | null; mailbox_end_date: string | null;
  hardware_available: boolean | null; investment_ticket_ref: string | null;
  it_closure_confirmed: boolean; manager_closure_confirmed: boolean; mailbox_retention_days: number;
  mailbox_archived_at: string | null; version: number; pending_actions?: PendingAction[];
}
export interface Audit { id: number; actor_role: string; action: string; new_status: Status; comment: string | null; timestamp: string; }
export interface Timeline { user: User; audit_logs: Audit[]; pending_actions: PendingAction[]; }
export interface Notification { id: number; target_user_id: number; title: string; message: string; type: string; is_read: boolean; created_at: string; }
export interface ChecklistStep { key: string; completed: boolean; }
export interface Session { access_token: string; expires_at: string; }
export const statusKeys: Status[] = ['PENDING_IT_CHECK', 'ON_HOLD_HARDWARE', 'ACCOUNT_PROVISIONED', 'ACTIVE', 'REJECTED', 'OFFBOARDING_INITIATED', 'MAILBOX_MONITORING', 'REMINDER_SENT', 'CLOSED'];
export const actionLabels: Record<Action, string> = { 'hardware-check': 'checkHardware', reject: 'rejectRequest', 'resolve-hardware': 'resolveHardware', activate: 'activate', offboard: 'offboard', 'simulate-departure': 'simulateDeparture', 'simulate-reminder': 'simulateJ3', 'confirm-closure': 'confirmClosure' };
const specialLabels: Partial<Record<Status, string>> = { PENDING_IT_CHECK: 'statusPendingIt', ACCOUNT_PROVISIONED: 'statusAccountProvisioned', OFFBOARDING_INITIATED: 'statusOffboardingScheduled' };
export const statusLabel = (status: Status) => specialLabels[status] || status;
export const departureStatuses: Status[] = ['OFFBOARDING_INITIATED', 'MAILBOX_MONITORING', 'REMINDER_SENT', 'CLOSED'];
export const needsAction = (user: User) => user.status !== 'ACTIVE' && Boolean(user.pending_actions?.some(action => action.can_execute));

export type Track = 'sent' | 'progress' | 'paused' | 'validated';
export interface TrackInfo { reached: Track[]; current: Track | null; rejected: boolean; hint: string; }
const afterValidation: Status[] = ['ACTIVE', 'OFFBOARDING_INITIATED', 'MAILBOX_MONITORING', 'REMINDER_SENT', 'CLOSED'];
/** Maps the server-side status to the four requester-facing stages. */
export function trackOf(status: Status): TrackInfo {
  if (afterValidation.includes(status)) return { reached: ['sent', 'progress', 'validated'], current: 'validated', rejected: false, hint: 'trackValidatedHint' };
  if (status === 'ON_HOLD_HARDWARE') return { reached: ['sent', 'progress', 'paused'], current: 'paused', rejected: false, hint: 'trackPausedHint' };
  if (status === 'REJECTED') return { reached: ['sent'], current: null, rejected: true, hint: 'rejectedHint' };
  if (status === 'ACCOUNT_PROVISIONED') return { reached: ['sent', 'progress'], current: 'progress', rejected: false, hint: 'trackApprovedHint' };
  if (status === 'PENDING_IT_CHECK') return { reached: ['sent', 'progress'], current: 'progress', rejected: false, hint: 'trackProgressHint' };
  return { reached: ['sent'], current: 'sent', rejected: false, hint: 'trackSentHint' };
}
export function daysUntil(iso: string | null, now = Date.now()) { return iso ? Math.ceil((new Date(iso).getTime() - now) / 86400000) : null; }
