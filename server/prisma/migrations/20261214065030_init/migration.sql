-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'DEPARTMENT_HEAD', 'STAFF');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('PENDING_ACTIVATION', 'ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "RegistrationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'INVITATION_SENT', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AssetStatus" AS ENUM ('IN_USE', 'IN_STORE', 'UNDER_REPAIR', 'DISPOSED');

-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'CANCELLED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "HistoryEventType" AS ENUM ('REGISTERED', 'ASSIGNED', 'TRANSFERRED', 'RETURNED', 'STATUS_CHANGED', 'LOCATION_CHANGED', 'DETAILS_UPDATED', 'DISPOSED', 'RESTORED');

-- CreateEnum
CREATE TYPE "VerificationScope" AS ENUM ('COLLEGE', 'DEPARTMENT');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('DRAFT', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReservationStatus" AS ENUM ('REQUESTED', 'APPROVED', 'CHECKED_OUT', 'RETURNED', 'REJECTED', 'CANCELLED', 'OVERDUE');

-- CreateEnum
CREATE TYPE "ProcurementType" AS ENUM ('NEW_PURCHASE', 'REPLACEMENT');

-- CreateEnum
CREATE TYPE "ProcurementStatus" AS ENUM ('SUBMITTED', 'DEPARTMENT_APPROVED', 'ADMIN_REVIEW', 'APPROVED', 'ORDERED', 'RECEIVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "Priority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "OtpPurpose" AS ENUM ('LOGIN', 'EMAIL_VERIFY', 'PHONE_VERIFY', 'PASSWORD_RESET', 'RECOVERY_CONTACT_VERIFY');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('APPROVAL', 'INVITATION', 'ASSET_ASSIGNED', 'TRANSFER', 'RESERVATION', 'PROCUREMENT', 'WARRANTY', 'VERIFICATION', 'ACCOUNT', 'SYSTEM');

-- CreateTable
CREATE TABLE "departments" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "employeeId" TEXT,
    "role" "UserRole" NOT NULL,
    "departmentId" UUID,
    "accountStatus" "AccountStatus" NOT NULL DEFAULT 'PENDING_ACTIVATION',
    "passwordHash" TEXT,
    "emailVerifiedAt" TIMESTAMPTZ(6),
    "phoneVerifiedAt" TIMESTAMPTZ(6),
    "recoveryEmail" TEXT,
    "recoveryPhone" TEXT,
    "recoveryVerifiedAt" TIMESTAMPTZ(6),
    "failedLoginAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMPTZ(6),
    "lastLoginAt" TIMESTAMPTZ(6),
    "suspendedAt" TIMESTAMPTZ(6),
    "suspensionReason" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_records" (
    "id" UUID NOT NULL,
    "employeeId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "departmentId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "approvedByUserId" UUID,
    "approvedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "employee_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_setup_codes" (
    "id" UUID NOT NULL,
    "codeHash" TEXT NOT NULL,
    "label" TEXT,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "consumedAt" TIMESTAMPTZ(6),
    "consumedByUserId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_setup_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registration_requests" (
    "id" UUID NOT NULL,
    "fullName" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "requestedRole" "UserRole" NOT NULL,
    "departmentId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "status" "RegistrationStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedByUserId" UUID,
    "reviewedAt" TIMESTAMPTZ(6),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "registration_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registration_invitations" (
    "id" UUID NOT NULL,
    "requestId" UUID,
    "userId" UUID NOT NULL,
    "invitedEmail" TEXT NOT NULL,
    "assignedRole" "UserRole" NOT NULL,
    "departmentId" UUID,
    "tokenHash" TEXT NOT NULL,
    "invitedByUserId" UUID NOT NULL,
    "sentAt" TIMESTAMPTZ(6),
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "consumedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registration_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "passkey_credentials" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "credentialId" TEXT NOT NULL,
    "publicKey" BYTEA NOT NULL,
    "counter" INTEGER NOT NULL DEFAULT 0,
    "transports" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "deviceType" TEXT,
    "backedUp" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMPTZ(6),

    CONSTRAINT "passkey_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userAgent" TEXT,
    "ipAddress" INET,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "otp_challenges" (
    "id" UUID NOT NULL,
    "userId" UUID,
    "purpose" "OtpPurpose" NOT NULL,
    "destination" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "consumedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "otp_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recovery_codes" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "codeHash" TEXT NOT NULL,
    "usedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recovery_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_categories" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "codePrefix" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "asset_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assets" (
    "id" UUID NOT NULL,
    "assetCode" TEXT NOT NULL,
    "publicToken" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "categoryId" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "building" TEXT,
    "room" TEXT NOT NULL,
    "locationNotes" TEXT,
    "status" "AssetStatus" NOT NULL DEFAULT 'IN_STORE',
    "purchaseDate" DATE NOT NULL,
    "purchaseCost" DECIMAL(12,2) NOT NULL,
    "vendor" TEXT,
    "purchaseReference" TEXT,
    "manufacturer" TEXT,
    "model" TEXT,
    "serialNumber" TEXT,
    "description" TEXT,
    "isBookable" BOOLEAN NOT NULL DEFAULT false,
    "procurementRequestId" UUID,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "disposedAt" TIMESTAMPTZ(6),
    "disposalReason" TEXT,
    "rowVersion" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_code_counters" (
    "departmentId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "nextValue" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "asset_code_counters_pkey" PRIMARY KEY ("departmentId","categoryId")
);

-- CreateTable
CREATE TABLE "asset_assignments" (
    "id" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "assignedToUserId" UUID NOT NULL,
    "assignedByUserId" UUID NOT NULL,
    "assignedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMPTZ(6),
    "endReason" TEXT,
    "purposeNotes" TEXT,
    "handoverConfirmedAt" TIMESTAMPTZ(6),
    "handoverConfirmedByUserId" UUID,
    "handoverChecklist" JSONB,
    "returnCondition" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asset_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_transfer_requests" (
    "id" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "requestedByUserId" UUID NOT NULL,
    "currentHolderUserId" UUID,
    "targetUserId" UUID,
    "targetDepartmentId" UUID,
    "reason" TEXT NOT NULL,
    "status" "TransferStatus" NOT NULL DEFAULT 'REQUESTED',
    "reviewedByUserId" UUID,
    "reviewedAt" TIMESTAMPTZ(6),
    "decisionNote" TEXT,
    "resultingAssignmentId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "asset_transfer_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_history" (
    "id" SERIAL NOT NULL,
    "assetId" UUID NOT NULL,
    "eventType" "HistoryEventType" NOT NULL,
    "actorUserId" UUID,
    "occurredAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fromStatus" "AssetStatus",
    "toStatus" "AssetStatus",
    "departmentId" UUID,
    "assignedToUserId" UUID,
    "summary" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asset_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_sessions" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "scope" "VerificationScope" NOT NULL,
    "departmentId" UUID,
    "sessionDate" DATE NOT NULL,
    "status" "VerificationStatus" NOT NULL DEFAULT 'DRAFT',
    "createdByUserId" UUID NOT NULL,
    "startedAt" TIMESTAMPTZ(6),
    "completedAt" TIMESTAMPTZ(6),
    "expectedCount" INTEGER NOT NULL DEFAULT 0,
    "verifiedCount" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "verification_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_expected_assets" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "expectedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_expected_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_scans" (
    "id" SERIAL NOT NULL,
    "sessionId" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "scannedByUserId" UUID NOT NULL,
    "scannedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isWithinScope" BOOLEAN NOT NULL,
    "note" TEXT,

    CONSTRAINT "verification_scans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_reservations" (
    "id" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "requestedByUserId" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "startAt" TIMESTAMPTZ(6) NOT NULL,
    "endAt" TIMESTAMPTZ(6) NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'REQUESTED',
    "approvedByUserId" UUID,
    "approvedAt" TIMESTAMPTZ(6),
    "checkedOutByUserId" UUID,
    "checkedOutAt" TIMESTAMPTZ(6),
    "returnedByUserId" UUID,
    "returnedAt" TIMESTAMPTZ(6),
    "rejectionReason" TEXT,
    "cancelledAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "asset_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "procurement_requests" (
    "id" UUID NOT NULL,
    "requestNumber" TEXT NOT NULL,
    "requestType" "ProcurementType" NOT NULL,
    "departmentId" UUID NOT NULL,
    "requestedByUserId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "priority" "Priority" NOT NULL DEFAULT 'NORMAL',
    "estimatedCost" DECIMAL(12,2),
    "existingAssetId" UUID,
    "status" "ProcurementStatus" NOT NULL DEFAULT 'SUBMITTED',
    "departmentReviewedByUserId" UUID,
    "departmentReviewedAt" TIMESTAMPTZ(6),
    "departmentReviewNote" TEXT,
    "adminReviewedByUserId" UUID,
    "adminReviewedAt" TIMESTAMPTZ(6),
    "adminReviewNote" TEXT,
    "orderedAt" TIMESTAMPTZ(6),
    "receivedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "procurement_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warranty_records" (
    "id" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "vendor" TEXT,
    "warrantyStart" DATE,
    "warrantyEnd" DATE,
    "serviceProvider" TEXT,
    "serviceContractRef" TEXT,
    "serviceContractDetails" TEXT,
    "nextServiceAt" DATE,
    "reminderDays" INTEGER[] DEFAULT ARRAY[30, 15, 7]::INTEGER[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "warranty_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" "NotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "linkUrl" TEXT,
    "readAt" TIMESTAMPTZ(6),
    "dedupeKey" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" SERIAL NOT NULL,
    "actorUserId" UUID,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "summary" TEXT NOT NULL,
    "metadata" JSONB,
    "ipAddress" INET,
    "userAgent" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_settings" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedByUserId" UUID,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "departments_name_key" ON "departments"("name");

-- CreateIndex
CREATE UNIQUE INDEX "departments_code_key" ON "departments"("code");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "users_employeeId_key" ON "users"("employeeId");

-- CreateIndex
CREATE INDEX "users_departmentId_role_idx" ON "users"("departmentId", "role");

-- CreateIndex
CREATE INDEX "users_accountStatus_idx" ON "users"("accountStatus");

-- CreateIndex
CREATE INDEX "users_role_idx" ON "users"("role");

-- CreateIndex
CREATE UNIQUE INDEX "employee_records_employeeId_key" ON "employee_records"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "admin_setup_codes_codeHash_key" ON "admin_setup_codes"("codeHash");

-- CreateIndex
CREATE INDEX "registration_requests_status_createdAt_idx" ON "registration_requests"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "registration_invitations_tokenHash_key" ON "registration_invitations"("tokenHash");

-- CreateIndex
CREATE INDEX "registration_invitations_userId_idx" ON "registration_invitations"("userId");

-- CreateIndex
CREATE INDEX "registration_invitations_expiresAt_idx" ON "registration_invitations"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "passkey_credentials_credentialId_key" ON "passkey_credentials"("credentialId");

-- CreateIndex
CREATE INDEX "passkey_credentials_userId_idx" ON "passkey_credentials"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_tokenHash_key" ON "sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "sessions_userId_revokedAt_idx" ON "sessions"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "sessions_expiresAt_idx" ON "sessions"("expiresAt");

-- CreateIndex
CREATE INDEX "otp_challenges_destination_purpose_createdAt_idx" ON "otp_challenges"("destination", "purpose", "createdAt");

-- CreateIndex
CREATE INDEX "otp_challenges_expiresAt_idx" ON "otp_challenges"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "recovery_codes_codeHash_key" ON "recovery_codes"("codeHash");

-- CreateIndex
CREATE INDEX "recovery_codes_userId_idx" ON "recovery_codes"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "asset_categories_name_key" ON "asset_categories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "asset_categories_codePrefix_key" ON "asset_categories"("codePrefix");

-- CreateIndex
CREATE UNIQUE INDEX "assets_assetCode_key" ON "assets"("assetCode");

-- CreateIndex
CREATE UNIQUE INDEX "assets_publicToken_key" ON "assets"("publicToken");

-- CreateIndex
CREATE UNIQUE INDEX "assets_serialNumber_key" ON "assets"("serialNumber");

-- CreateIndex
CREATE INDEX "assets_departmentId_status_idx" ON "assets"("departmentId", "status");

-- CreateIndex
CREATE INDEX "assets_categoryId_idx" ON "assets"("categoryId");

-- CreateIndex
CREATE INDEX "assets_status_idx" ON "assets"("status");

-- CreateIndex
CREATE INDEX "assets_serialNumber_idx" ON "assets"("serialNumber");

-- CreateIndex
CREATE INDEX "assets_name_idx" ON "assets"("name");

-- CreateIndex
CREATE INDEX "asset_assignments_assetId_idx" ON "asset_assignments"("assetId");

-- CreateIndex
CREATE INDEX "asset_assignments_assignedToUserId_idx" ON "asset_assignments"("assignedToUserId");

-- CreateIndex
CREATE INDEX "asset_assignments_departmentId_endedAt_idx" ON "asset_assignments"("departmentId", "endedAt");

-- CreateIndex
CREATE INDEX "asset_transfer_requests_assetId_idx" ON "asset_transfer_requests"("assetId");

-- CreateIndex
CREATE INDEX "asset_transfer_requests_requestedByUserId_status_idx" ON "asset_transfer_requests"("requestedByUserId", "status");

-- CreateIndex
CREATE INDEX "asset_transfer_requests_status_idx" ON "asset_transfer_requests"("status");

-- CreateIndex
CREATE INDEX "asset_history_assetId_occurredAt_idx" ON "asset_history"("assetId", "occurredAt");

-- CreateIndex
CREATE INDEX "asset_history_eventType_idx" ON "asset_history"("eventType");

-- CreateIndex
CREATE INDEX "verification_sessions_status_sessionDate_idx" ON "verification_sessions"("status", "sessionDate");

-- CreateIndex
CREATE INDEX "verification_expected_assets_assetId_idx" ON "verification_expected_assets"("assetId");

-- CreateIndex
CREATE UNIQUE INDEX "verification_expected_assets_sessionId_assetId_key" ON "verification_expected_assets"("sessionId", "assetId");

-- CreateIndex
CREATE INDEX "verification_scans_sessionId_assetId_idx" ON "verification_scans"("sessionId", "assetId");

-- CreateIndex
CREATE INDEX "verification_scans_sessionId_scannedAt_idx" ON "verification_scans"("sessionId", "scannedAt");

-- CreateIndex
CREATE INDEX "asset_reservations_assetId_startAt_idx" ON "asset_reservations"("assetId", "startAt");

-- CreateIndex
CREATE INDEX "asset_reservations_requestedByUserId_status_idx" ON "asset_reservations"("requestedByUserId", "status");

-- CreateIndex
CREATE INDEX "asset_reservations_status_idx" ON "asset_reservations"("status");

-- CreateIndex
CREATE UNIQUE INDEX "procurement_requests_requestNumber_key" ON "procurement_requests"("requestNumber");

-- CreateIndex
CREATE INDEX "procurement_requests_departmentId_status_idx" ON "procurement_requests"("departmentId", "status");

-- CreateIndex
CREATE INDEX "procurement_requests_requestedByUserId_idx" ON "procurement_requests"("requestedByUserId");

-- CreateIndex
CREATE INDEX "procurement_requests_status_createdAt_idx" ON "procurement_requests"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "warranty_records_assetId_key" ON "warranty_records"("assetId");

-- CreateIndex
CREATE INDEX "warranty_records_warrantyEnd_idx" ON "warranty_records"("warrantyEnd");

-- CreateIndex
CREATE INDEX "warranty_records_nextServiceAt_idx" ON "warranty_records"("nextServiceAt");

-- CreateIndex
CREATE INDEX "notifications_userId_readAt_createdAt_idx" ON "notifications"("userId", "readAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_userId_dedupeKey_key" ON "notifications"("userId", "dedupeKey");

-- CreateIndex
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_actorUserId_createdAt_idx" ON "audit_logs"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_entityType_entityId_idx" ON "audit_logs"("entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "system_settings_key_key" ON "system_settings"("key");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "passkey_credentials" ADD CONSTRAINT "passkey_credentials_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "asset_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfer_requests" ADD CONSTRAINT "asset_transfer_requests_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_history" ADD CONSTRAINT "asset_history_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_expected_assets" ADD CONSTRAINT "verification_expected_assets_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "verification_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_scans" ADD CONSTRAINT "verification_scans_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "verification_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_reservations" ADD CONSTRAINT "asset_reservations_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warranty_records" ADD CONSTRAINT "warranty_records_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
