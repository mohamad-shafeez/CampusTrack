import type { Prisma, NotificationType, UserRole } from '@prisma/client';

type Db = Prisma.TransactionClient;

export interface AuditInput {
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function writeAudit(tx: Db, input: AuditInput): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      summary: input.summary,
      metadata: input.metadata,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null
    }
  });
}

export interface HistoryInput {
  assetId: string;
  eventType: Prisma.AssetHistoryCreateInput['eventType'];
  actorUserId?: string | null;
  fromStatus?: Prisma.AssetHistoryCreateInput['fromStatus'];
  toStatus?: Prisma.AssetHistoryCreateInput['toStatus'];
  departmentId?: string | null;
  assignedToUserId?: string | null;
  summary: string;
  metadata?: Prisma.InputJsonValue;
}

export async function writeHistory(tx: Db, input: HistoryInput): Promise<void> {
  await tx.assetHistory.create({
    data: {
      assetId: input.assetId,
      eventType: input.eventType,
      actorUserId: input.actorUserId ?? null,
      fromStatus: input.fromStatus,
      toStatus: input.toStatus,
      departmentId: input.departmentId ?? null,
      assignedToUserId: input.assignedToUserId ?? null,
      summary: input.summary,
      metadata: input.metadata
    }
  });
}

export interface NotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  linkUrl?: string | null;
  dedupeKey?: string | null;
}

export async function notify(tx: Db, input: NotificationInput): Promise<boolean> {
  const result = await tx.notification.createMany({
    data: {
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      linkUrl: input.linkUrl ?? null,
      dedupeKey: input.dedupeKey ?? null
    },
    skipDuplicates: Boolean(input.dedupeKey)
  });
  return result.count > 0;
}

export async function notifyRoles(
  tx: Db,
  roles: UserRole[],
  input: Omit<NotificationInput, 'userId'>,
): Promise<void> {
  const users = await tx.user.findMany({
    where: { role: { in: roles }, accountStatus: 'ACTIVE' },
    select: { id: true }
  });
  await Promise.all(users.map((user) => notify(tx, { ...input, userId: user.id })));
}

export async function notifyDepartment(
  tx: Db,
  departmentId: string,
  input: Omit<NotificationInput, 'userId'>,
): Promise<void> {
  const users = await tx.user.findMany({
    where: {
      departmentId,
      role: { in: ['DEPARTMENT_HEAD', 'STAFF'] },
      accountStatus: 'ACTIVE'
    },
    select: { id: true }
  });
  await Promise.all(users.map((user) => notify(tx, { ...input, userId: user.id })));
}
