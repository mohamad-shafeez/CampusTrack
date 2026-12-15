import type {
  AccountStatus,
  AssetStatus,
  Priority,
  ProcurementStatus,
  ProcurementType,
  ReservationStatus,
  TransferStatus,
  UserRole
} from '@campustrack/shared';

export interface Department {
  id: string;
  name: string;
  code: string;
  description?: string | null;
  isActive: boolean;
  _count?: { users: number; assets: number };
}

export interface Category {
  id: string;
  name: string;
  codePrefix: string;
  description?: string | null;
  isActive: boolean;
  _count?: { assets: number };
}

export interface UserSummary {
  id: string;
  fullName: string;
  email: string;
  employeeId?: string | null;
  phone?: string | null;
  role: UserRole;
  accountStatus: AccountStatus;
  departmentId?: string | null;
  department?: Department | null;
  recoveryEmail?: string | null;
  recoveryPhone?: string | null;
  lastLoginAt?: string | null;
  createdAt?: string;
}

export interface Asset {
  id: string;
  assetCode: string;
  publicToken: string;
  name: string;
  categoryId: string;
  departmentId: string;
  building?: string | null;
  room: string;
  locationNotes?: string | null;
  status: AssetStatus;
  purchaseDate: string;
  purchaseCost: string | number;
  vendor?: string | null;
  purchaseReference?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  serialNumber?: string | null;
  description?: string | null;
  isBookable: boolean;
  rowVersion: number;
  disposedAt?: string | null;
  disposalReason?: string | null;
  createdAt: string;
  updatedAt: string;
  category?: Category;
  department?: Department;
  currentHolder?: UserSummary | null;
  assignments?: Assignment[];
  warranty?: Warranty | null;
  procurementRequestId?: string | null;
}

export interface Assignment {
  id: string;
  assetId: string;
  departmentId: string;
  assignedToUserId: string;
  assignedByUserId: string;
  assignedAt: string;
  endedAt?: string | null;
  endReason?: string | null;
  purposeNotes?: string | null;
  returnCondition?: string | null;
  handoverConfirmedAt?: string | null;
  handoverConfirmedByUserId?: string | null;
  handoverChecklist?: Record<string, boolean> | null;
  asset?: Asset;
  assignedTo?: UserSummary | null;
  assignedBy?: UserSummary | null;
}

export interface AssetHistory {
  id: number | string;
  assetId: string;
  eventType: string;
  actorUserId?: string | null;
  fromStatus?: string | null;
  toStatus?: string | null;
  departmentId?: string | null;
  assignedToUserId?: string | null;
  summary: string;
  metadata?: Record<string, unknown> | null;
  occurredAt: string;
  actor?: UserSummary | null;
}

export interface PublicAsset {
  assetCode: string;
  name: string;
  category: string;
  department: string;
  departmentCode: string;
  status: AssetStatus;
  building?: string | null;
  room: string;
  locationNotes?: string | null;
  description?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  isBookable: boolean;
  warrantyEnd?: string | null;
  nextServiceAt?: string | null;
  retired: boolean;
}

export interface AssetDetail {
  asset: Asset;
  currentHolder: (Assignment & { holder: UserSummary | null }) | null;
  assignments: Assignment[];
  history: AssetHistory[];
  warranty: Warranty | null;
  reservations: Reservation[];
}

export interface Warranty {
  id: string;
  assetId: string;
  vendor?: string | null;
  warrantyStart?: string | null;
  warrantyEnd?: string | null;
  serviceProvider?: string | null;
  serviceContractRef?: string | null;
  serviceContractDetails?: string | null;
  nextServiceAt?: string | null;
  reminderDays: number[];
  isActive: boolean;
  asset?: Asset;
}

export interface Notification {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  linkUrl?: string | null;
  readAt?: string | null;
  createdAt: string;
}

export interface AuditEvent {
  id: number | string;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  actor?: { id?: string; fullName: string; email?: string } | null;
}

export interface Transfer {
  id: string;
  assetId: string;
  requestedByUserId: string;
  currentHolderUserId: string;
  targetUserId?: string | null;
  targetDepartmentId?: string | null;
  reason: string;
  status: TransferStatus;
  reviewedByUserId?: string | null;
  reviewedAt?: string | null;
  decisionNote?: string | null;
  resultingAssignmentId?: string | null;
  createdAt: string;
  asset?: Asset;
  requester?: UserSummary | null;
  currentHolder?: UserSummary | null;
  targetUser?: UserSummary | null;
}

export interface Reservation {
  id: string;
  assetId: string;
  requestedByUserId: string;
  departmentId: string;
  purpose: string;
  startAt: string;
  endAt: string;
  status: ReservationStatus;
  approvedByUserId?: string | null;
  approvedAt?: string | null;
  rejectionReason?: string | null;
  checkedOutByUserId?: string | null;
  checkedOutAt?: string | null;
  returnedByUserId?: string | null;
  returnedAt?: string | null;
  createdAt: string;
  asset?: Asset;
  requestedBy?: UserSummary | null;
}

export interface ProcurementRequest {
  id: string;
  requestNumber: string;
  requestType: ProcurementType;
  departmentId: string;
  requestedByUserId: string;
  categoryId: string;
  quantity: number;
  reason: string;
  priority: Priority;
  estimatedCost?: string | number | null;
  existingAssetId?: string | null;
  status: ProcurementStatus;
  departmentReviewedByUserId?: string | null;
  departmentReviewedAt?: string | null;
  departmentReviewNote?: string | null;
  adminReviewedByUserId?: string | null;
  adminReviewedAt?: string | null;
  adminReviewNote?: string | null;
  orderedAt?: string | null;
  receivedAt?: string | null;
  createdAt: string;
  department?: Department | null;
  category?: Category | null;
}

export interface VerificationSession {
  id: string;
  name: string;
  scope: 'COLLEGE' | 'DEPARTMENT';
  departmentId?: string | null;
  sessionDate: string;
  status: 'DRAFT' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  createdByUserId: string;
  startedAt?: string | null;
  completedAt?: string | null;
  expectedCount: number;
  verifiedCount: number;
  notes?: string | null;
  createdAt: string;
}

export interface VerificationScan {
  id: string;
  sessionId: string;
  assetId: string;
  scannedByUserId: string;
  scannedAt: string;
  isWithinScope: boolean;
  note?: string | null;
  scannedBy?: { id?: string; fullName: string } | null;
}

export interface DashboardData {
  role: UserRole;
  snapshot?: {
    totals: {
      assets: number;
      purchaseCost: number;
      status: Record<string, number>;
      allocated: number;
      available: number;
      repairs: number;
      disposed: number;
    };
    byDepartment: Array<{ id: string; name: string; code: string; count: number; cost: number }>;
    byCategory: Array<{ id: string; name: string; codePrefix: string; count: number }>;
    warranty: { expiring: number; expired: number; missing: number };
    monthly: Array<{ month: string; count: number; cost: number }>;
  };
  pendingRegistrations?: number;
  pendingTransfers?: number;
  openProcurement?: number;
  upcomingReservations?: number;
  activity?: AuditEvent[];
  departmentId?: string;
  status?: Record<string, number>;
  staff?: number;
  pendingProcurement?: number;
  warrantyAlerts?: number;
  recentActivity?: AuditEvent[];
  categories?: Category[];
  assignments?: Assignment[];
  reservations?: Reservation[];
  transfers?: Transfer[];
  procurement?: ProcurementRequest[];
  notifications?: Notification[];
  unread?: number;
  dueReturns?: Reservation[];
}

export interface Passkey {
  id: string;
  deviceType?: string | null;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt?: string | null;
}

export interface SessionInfo {
  id: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
}

export interface ReportData {
  totals: {
    assets: number;
    purchaseCost: number;
    status: Record<string, number>;
    allocated: number;
    available: number;
    repairs: number;
    disposed: number;
  };
  byDepartment: Array<{ id: string; name: string; code: string; count: number; cost: number }>;
  byCategory: Array<{ id: string; name: string; codePrefix: string; count: number }>;
  warranty: { expiring: number; expired: number; missing: number };
  monthly: Array<{ month: string; count: number; cost: number }>;
  departments: Department[];
  categories: Category[];
}
