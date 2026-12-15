import { z } from 'zod';

export const USER_ROLES = ['ADMIN', 'DEPARTMENT_HEAD', 'STAFF'] as const;
export type UserRole = (typeof USER_ROLES)[number];
export const userRoleSchema = z.enum(USER_ROLES);

export const ACCOUNT_STATUSES = ['PENDING_ACTIVATION', 'ACTIVE', 'SUSPENDED'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];
export const accountStatusSchema = z.enum(ACCOUNT_STATUSES);

export const REGISTRATION_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'INVITATION_SENT',
  'COMPLETED',
  'CANCELLED'
] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];
export const registrationStatusSchema = z.enum(REGISTRATION_STATUSES);

export const ASSET_STATUSES = ['IN_USE', 'IN_STORE', 'UNDER_REPAIR', 'DISPOSED'] as const;
export type AssetStatus = (typeof ASSET_STATUSES)[number];
export const assetStatusSchema = z.enum(ASSET_STATUSES);

export const TRANSFER_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
  'COMPLETED'
] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];
export const transferStatusSchema = z.enum(TRANSFER_STATUSES);

export const HISTORY_EVENT_TYPES = [
  'REGISTERED',
  'ASSIGNED',
  'TRANSFERRED',
  'RETURNED',
  'STATUS_CHANGED',
  'LOCATION_CHANGED',
  'DETAILS_UPDATED',
  'DISPOSED',
  'RESTORED'
] as const;
export type HistoryEventType = (typeof HISTORY_EVENT_TYPES)[number];
export const historyEventTypeSchema = z.enum(HISTORY_EVENT_TYPES);

export const VERIFICATION_SCOPES = ['COLLEGE', 'DEPARTMENT'] as const;
export type VerificationScope = (typeof VERIFICATION_SCOPES)[number];
export const verificationScopeSchema = z.enum(VERIFICATION_SCOPES);

export const VERIFICATION_STATUSES = ['DRAFT', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];
export const verificationStatusSchema = z.enum(VERIFICATION_STATUSES);

export const RESERVATION_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'CHECKED_OUT',
  'RETURNED',
  'REJECTED',
  'CANCELLED',
  'OVERDUE'
] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];
export const reservationStatusSchema = z.enum(RESERVATION_STATUSES);

export const PROCUREMENT_TYPES = ['NEW_PURCHASE', 'REPLACEMENT'] as const;
export type ProcurementType = (typeof PROCUREMENT_TYPES)[number];
export const procurementTypeSchema = z.enum(PROCUREMENT_TYPES);

export const PROCUREMENT_STATUSES = [
  'SUBMITTED',
  'DEPARTMENT_APPROVED',
  'ADMIN_REVIEW',
  'APPROVED',
  'ORDERED',
  'RECEIVED',
  'REJECTED',
  'CANCELLED'
] as const;
export type ProcurementStatus = (typeof PROCUREMENT_STATUSES)[number];
export const procurementStatusSchema = z.enum(PROCUREMENT_STATUSES);

export const PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const prioritySchema = z.enum(PRIORITIES);

export const OTP_PURPOSES = [
  'LOGIN',
  'EMAIL_VERIFY',
  'PHONE_VERIFY',
  'PASSWORD_RESET',
  'RECOVERY_CONTACT_VERIFY'
] as const;
export type OtpPurpose = (typeof OTP_PURPOSES)[number];
export const otpPurposeSchema = z.enum(OTP_PURPOSES);

export const NOTIFICATION_TYPES = [
  'APPROVAL',
  'INVITATION',
  'ASSET_ASSIGNED',
  'TRANSFER',
  'RESERVATION',
  'PROCUREMENT',
  'WARRANTY',
  'VERIFICATION',
  'ACCOUNT',
  'SYSTEM'
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
export const notificationTypeSchema = z.enum(NOTIFICATION_TYPES);

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Admin',
  DEPARTMENT_HEAD: 'Department Head',
  STAFF: 'Staff'
};

export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  PENDING_ACTIVATION: 'Pending activation',
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended'
};

export const REGISTRATION_STATUS_LABELS: Record<RegistrationStatus, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  INVITATION_SENT: 'Invitation sent',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled'
};

export const ASSET_STATUS_LABELS: Record<AssetStatus, string> = {
  IN_USE: 'In Use',
  IN_STORE: 'In Store',
  UNDER_REPAIR: 'Under Repair',
  DISPOSED: 'Disposed'
};

export const TRANSFER_STATUS_LABELS: Record<TransferStatus, string> = {
  REQUESTED: 'Requested',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  COMPLETED: 'Completed'
};

export const HISTORY_EVENT_LABELS: Record<HistoryEventType, string> = {
  REGISTERED: 'Registered',
  ASSIGNED: 'Assigned',
  TRANSFERRED: 'Transferred',
  RETURNED: 'Returned',
  STATUS_CHANGED: 'Status changed',
  LOCATION_CHANGED: 'Location changed',
  DETAILS_UPDATED: 'Details updated',
  DISPOSED: 'Disposed',
  RESTORED: 'Restored'
};

export const RESERVATION_STATUS_LABELS: Record<ReservationStatus, string> = {
  REQUESTED: 'Requested',
  APPROVED: 'Approved',
  CHECKED_OUT: 'Checked out',
  RETURNED: 'Returned',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  OVERDUE: 'Overdue'
};

export const PROCUREMENT_STATUS_LABELS: Record<ProcurementStatus, string> = {
  SUBMITTED: 'Submitted',
  DEPARTMENT_APPROVED: 'Department approved',
  ADMIN_REVIEW: 'Admin review',
  APPROVED: 'Approved',
  ORDERED: 'Ordered',
  RECEIVED: 'Received',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled'
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  LOW: 'Low',
  NORMAL: 'Normal',
  HIGH: 'High',
  URGENT: 'Urgent'
};
