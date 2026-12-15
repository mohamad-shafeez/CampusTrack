import type { Prisma } from '@prisma/client';
import { randomToken } from './auth';

export async function nextAssetCode(
  tx: Prisma.TransactionClient,
  input: { departmentId: string; categoryId: string; departmentCode: string; categoryPrefix: string },
): Promise<string> {
  for (let attempt = 0; attempt < 10_000; attempt += 1) {
    const rows = await tx.$queryRaw<Array<{ nextValue: number }>>`
      INSERT INTO asset_code_counters ("departmentId", "categoryId", "nextValue")
      VALUES (${input.departmentId}::uuid, ${input.categoryId}::uuid, 2)
      ON CONFLICT ("departmentId", "categoryId")
      DO UPDATE SET "nextValue" = asset_code_counters."nextValue" + 1
      RETURNING "nextValue"
    `;
    const allocated = rows[0]?.nextValue ?? 2;
    const code = `${input.departmentCode}-${input.categoryPrefix}-${String(allocated - 1).padStart(3, '0')}`;
    const existing = await tx.asset.findUnique({ where: { assetCode: code }, select: { id: true } });
    if (!existing) {
      return code;
    }
  }
  throw new Error('Unable to allocate a unique asset code.');
}

export function newPublicToken(): string {
  return randomToken(24);
}
