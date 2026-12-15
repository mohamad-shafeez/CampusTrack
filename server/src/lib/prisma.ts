import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { campustrackPrisma?: PrismaClient };

export const prisma =
  globalForPrisma.campustrackPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error']
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.campustrackPrisma = prisma;
}
