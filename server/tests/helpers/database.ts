import { describe } from 'vitest';

/**
 * Database-backed suites are opt-in until Phase 2 introduces Prisma.
 * Phase 2 will extend this helper with transactional cleanup and seed fixtures.
 */
export const hasTestDatabase = Boolean(process.env.DATABASE_URL);

export function describeWithDatabase(name: string, factory: () => void): void {
  if (hasTestDatabase) {
    describe(name, factory);
    return;
  }

  describe.skip(name, factory);
}
