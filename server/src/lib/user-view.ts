import type { Prisma } from '@prisma/client';

export const safeUserSelect = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  employeeId: true,
  role: true,
  departmentId: true,
  accountStatus: true,
  emailVerifiedAt: true,
  phoneVerifiedAt: true,
  recoveryEmail: true,
  recoveryPhone: true,
  recoveryVerifiedAt: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  department: { select: { id: true, name: true, code: true } }
} satisfies Prisma.UserSelect;

export type SafeUser = Prisma.UserGetPayload<{ select: typeof safeUserSelect }>;

export const directoryUserSelect = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  employeeId: true,
  role: true,
  departmentId: true,
  accountStatus: true,
  emailVerifiedAt: true,
  phoneVerifiedAt: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  department: { select: { id: true, name: true, code: true } }
} satisfies Prisma.UserSelect;

export function presentUser<T extends { department: { name: string; code: string } | null }>(user: T) {
  return {
    ...user,
    departmentName: user.department?.name ?? null,
    departmentCode: user.department?.code ?? null
  };
}
