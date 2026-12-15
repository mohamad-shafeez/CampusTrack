import '../src/config/env';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { hashPassword } from '../src/lib/auth';
import { prisma } from '../src/lib/prisma';
import { describeWithDatabase } from './helpers/database';

interface AuthSession {
  cookie: string;
  csrfToken: string;
}

interface CreatedAsset {
  id: string;
  assetCode: string;
  name: string;
  departmentId: string;
  status: string;
  rowVersion: number;
}

function extractCookieHeader(setCookie: string[] | string | undefined): string {
  const entries = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  return entries
    .map((entry) => entry.split(';')[0]?.trim())
    .filter((pair): pair is string => Boolean(pair))
    .join('; ');
}

describeWithDatabase('real-life integration scenarios', () => {
  const app = createApp();
  const runId = randomBytes(4).toString('hex');
  const testPassword = 'TestPassword@2026!';

  let cseDeptId = '';
  let eceDeptId = '';
  let categoryId = '';

  let cseHeadId = '';
  let cseHeadEmail = '';
  let cseHeadSession: AuthSession;

  let eceHeadId = '';
  let eceHeadEmail = '';
  let eceHeadSession: AuthSession;

  let cseStaff1Id = '';
  let cseStaff2Id = '';

  const createdUserIds: string[] = [];
  const createdSessionIds: string[] = [];

  async function loginAs(identifier: string, password: string): Promise<AuthSession> {
    const csrfRes = await request(app).get('/api/auth/csrf');
    expect(csrfRes.status).toBe(200);

    const initialCsrf = csrfRes.body.data.csrfToken as string;
    const initialCookie = extractCookieHeader(csrfRes.headers['set-cookie']);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .set('Cookie', initialCookie)
      .set('x-csrf-token', initialCsrf)
      .send({ identifier, password });

    expect(loginRes.status).toBe(200);

    return {
      cookie: extractCookieHeader(loginRes.headers['set-cookie']),
      csrfToken: loginRes.body.data.csrfToken as string
    };
  }

  async function createAssetAs(
    session: AuthSession,
    departmentId: string,
    label: string,
  ): Promise<CreatedAsset> {
    const response = await request(app)
      .post('/api/assets')
      .set('Cookie', session.cookie)
      .set('x-csrf-token', session.csrfToken)
      .send({
        name: `${label} ${runId}`,
        categoryId,
        departmentId,
        building: 'Academic Block',
        room: `Room ${runId}`,
        status: 'IN_STORE',
        purchaseDate: '2026-01-15',
        purchaseCost: 45000,
        isBookable: false
      });

    expect(response.status).toBe(201);
    return response.body.data.asset as CreatedAsset;
  }

  beforeAll(async () => {
    const passwordHash = await hashPassword(testPassword);

    const cseDept =
      (await prisma.department.findUnique({ where: { code: 'CSE' } })) ??
      (await prisma.department.create({
        data: {
          name: `Computer Science ${runId}`,
          code: 'CSE',
          description: 'Computing labs and classrooms'
        }
      }));

    const eceDept =
      (await prisma.department.findUnique({ where: { code: 'ECE' } })) ??
      (await prisma.department.create({
        data: {
          name: `Electronics ${runId}`,
          code: 'ECE',
          description: 'Electronics and embedded systems'
        }
      }));

    const category =
      (await prisma.assetCategory.findFirst({ where: { isActive: true } })) ??
      (await prisma.assetCategory.create({
        data: {
          name: `Laptop ${runId}`,
          codePrefix: 'LAP',
          description: 'Test asset category'
        }
      }));

    cseDeptId = cseDept.id;
    eceDeptId = eceDept.id;
    categoryId = category.id;

    cseHeadEmail = `test-cse-head-${runId}@campustrack.test`;
    eceHeadEmail = `test-ece-head-${runId}@campustrack.test`;

    const [cseHead, eceHead, staff1, staff2] = await Promise.all([
      prisma.user.create({
        data: {
          fullName: `CSE Test Head ${runId}`,
          email: cseHeadEmail,
          employeeId: `TCH-${runId}`,
          role: 'DEPARTMENT_HEAD',
          departmentId: cseDeptId,
          accountStatus: 'ACTIVE',
          passwordHash,
          emailVerifiedAt: new Date()
        }
      }),
      prisma.user.create({
        data: {
          fullName: `ECE Test Head ${runId}`,
          email: eceHeadEmail,
          employeeId: `TEH-${runId}`,
          role: 'DEPARTMENT_HEAD',
          departmentId: eceDeptId,
          accountStatus: 'ACTIVE',
          passwordHash,
          emailVerifiedAt: new Date()
        }
      }),
      prisma.user.create({
        data: {
          fullName: `CSE Test Staff One ${runId}`,
          email: `test-cse-staff1-${runId}@campustrack.test`,
          employeeId: `TCS1-${runId}`,
          role: 'STAFF',
          departmentId: cseDeptId,
          accountStatus: 'ACTIVE',
          passwordHash,
          emailVerifiedAt: new Date()
        }
      }),
      prisma.user.create({
        data: {
          fullName: `CSE Test Staff Two ${runId}`,
          email: `test-cse-staff2-${runId}@campustrack.test`,
          employeeId: `TCS2-${runId}`,
          role: 'STAFF',
          departmentId: cseDeptId,
          accountStatus: 'ACTIVE',
          passwordHash,
          emailVerifiedAt: new Date()
        }
      })
    ]);

    cseHeadId = cseHead.id;
    eceHeadId = eceHead.id;
    cseStaff1Id = staff1.id;
    cseStaff2Id = staff2.id;
    createdUserIds.push(cseHeadId, eceHeadId, cseStaff1Id, cseStaff2Id);

    [cseHeadSession, eceHeadSession] = await Promise.all([
      loginAs(cseHeadEmail, testPassword),
      loginAs(eceHeadEmail, testPassword)
    ]);
  }, 20_000);

  afterAll(async () => {
    try {
      if (createdSessionIds.length > 0) {
        await prisma.verificationSession.deleteMany({
          where: { id: { in: createdSessionIds } }
        });
      }
      if (createdUserIds.length > 0) {
        await prisma.notification.deleteMany({
          where: { userId: { in: createdUserIds } }
        });
        await prisma.session.deleteMany({
          where: { userId: { in: createdUserIds } }
        });
      }
    } finally {
      await prisma.$disconnect();
    }
  }, 20_000);

  it('prevents double assignment under a concurrent assignment race', async () => {
    const asset = await createAssetAs(cseHeadSession, cseDeptId, 'Race Laptop');

    const [resA, resB] = await Promise.all([
      request(app)
        .post(`/api/assets/${asset.id}/assign`)
        .set('Cookie', cseHeadSession.cookie)
        .set('x-csrf-token', cseHeadSession.csrfToken)
        .send({ assignedToUserId: cseStaff1Id, notes: 'Concurrent race A' }),
      request(app)
        .post(`/api/assets/${asset.id}/assign`)
        .set('Cookie', cseHeadSession.cookie)
        .set('x-csrf-token', cseHeadSession.csrfToken)
        .send({ assignedToUserId: cseStaff2Id, notes: 'Concurrent race B' })
    ]);

    const responses = [resA, resB];
    const successes = responses.filter((res) => res.status === 200 || res.status === 201);
    const conflicts = responses.filter((res) => res.status === 409);

    expect(successes).toHaveLength(1);
    expect(conflicts).toHaveLength(1);

    const openAssignments = await prisma.assetAssignment.findMany({
      where: { assetId: asset.id, endedAt: null }
    });

    expect(openAssignments).toHaveLength(1);
    expect(openAssignments[0]?.assignedToUserId).toBe(
      successes[0]?.body.data.assignment.assignedToUserId,
    );
  }, 20_000);

  it('enforces append-only asset_history via PostgreSQL trigger on UPDATE and DELETE', async () => {
    const asset = await createAssetAs(cseHeadSession, cseDeptId, 'AppendOnly Asset');
    const historyRow = await prisma.assetHistory.findFirstOrThrow({
      where: { assetId: asset.id }
    });

    await expect(
      prisma.$executeRaw`UPDATE asset_history SET summary = 'Tampered history' WHERE id = ${historyRow.id}`,
    ).rejects.toThrow(/append-only|cannot be updated or deleted/i);

    await expect(
      prisma.$executeRaw`DELETE FROM asset_history WHERE id = ${historyRow.id}`,
    ).rejects.toThrow(/append-only|cannot be updated or deleted/i);

    const intactRow = await prisma.assetHistory.findUnique({
      where: { id: historyRow.id }
    });
    expect(intactRow).not.toBeNull();
    expect(intactRow?.summary).toBe(historyRow.summary);
  }, 20_000);

  it('denies a CSE Department Head read, edit, and assignment access to an ECE asset', async () => {
    const eceAsset = await createAssetAs(eceHeadSession, eceDeptId, 'ECE Oscilloscope');

    const getRes = await request(app)
      .get(`/api/assets/${eceAsset.id}`)
      .set('Cookie', cseHeadSession.cookie);
    expect([403, 404]).toContain(getRes.status);

    const patchRes = await request(app)
      .patch(`/api/assets/${eceAsset.id}`)
      .set('Cookie', cseHeadSession.cookie)
      .set('x-csrf-token', cseHeadSession.csrfToken)
      .send({
        name: 'Unauthorized CSE Edit',
        rowVersion: eceAsset.rowVersion
      });
    expect([403, 404]).toContain(patchRes.status);

    const assignRes = await request(app)
      .post(`/api/assets/${eceAsset.id}/assign`)
      .set('Cookie', cseHeadSession.cookie)
      .set('x-csrf-token', cseHeadSession.csrfToken)
      .send({ assignedToUserId: cseStaff1Id, notes: 'Cross-department allot attempt' });
    expect([403, 404]).toContain(assignRes.status);

    const unchanged = await prisma.asset.findUniqueOrThrow({ where: { id: eceAsset.id } });
    expect(unchanged.name).toBe(eceAsset.name);
    expect(unchanged.status).toBe('IN_STORE');
  }, 20_000);

  it('deduplicates repeated scans of the same asset in a physical verification session', async () => {
    const asset = await createAssetAs(cseHeadSession, cseDeptId, 'Verify Asset');

    const createRes = await request(app)
      .post('/api/verification/sessions')
      .set('Cookie', cseHeadSession.cookie)
      .set('x-csrf-token', cseHeadSession.csrfToken)
      .send({
        name: `Physical Verification ${runId}`,
        scope: 'DEPARTMENT',
        departmentId: cseDeptId,
        sessionDate: '2026-12-15'
      });

    expect(createRes.status).toBe(201);
    const sessionId = createRes.body.data.session.id as string;
    createdSessionIds.push(sessionId);
    expect(createRes.body.data.session.verifiedCount).toBe(0);

    const startRes = await request(app)
      .post(`/api/verification/sessions/${sessionId}/start`)
      .set('Cookie', cseHeadSession.cookie)
      .set('x-csrf-token', cseHeadSession.csrfToken)
      .send({});

    expect(startRes.status).toBe(200);
    expect(startRes.body.data.session.status).toBe('IN_PROGRESS');

    const firstScanRes = await request(app)
      .post(`/api/verification/sessions/${sessionId}/scan`)
      .set('Cookie', cseHeadSession.cookie)
      .set('x-csrf-token', cseHeadSession.csrfToken)
      .send({ assetId: asset.id });

    expect(firstScanRes.status).toBe(201);
    expect(firstScanRes.body.data.isWithinScope).toBe(true);
    expect(firstScanRes.body.data.duplicate).toBe(false);

    const secondScanRes = await request(app)
      .post(`/api/verification/sessions/${sessionId}/scan`)
      .set('Cookie', cseHeadSession.cookie)
      .set('x-csrf-token', cseHeadSession.csrfToken)
      .send({ assetId: asset.id });

    expect(secondScanRes.status).toBe(201);
    expect(secondScanRes.body.data.isWithinScope).toBe(true);
    expect(secondScanRes.body.data.duplicate).toBe(true);

    const sessionRes = await request(app)
      .get(`/api/verification/sessions/${sessionId}`)
      .set('Cookie', cseHeadSession.cookie);

    expect(sessionRes.status).toBe(200);
    expect(sessionRes.body.data.session.verifiedCount).toBe(1);
    expect(sessionRes.body.data.summary.verified).toBe(1);
    expect(sessionRes.body.data.summary.duplicates).toBe(1);

    const dbSession = await prisma.verificationSession.findUniqueOrThrow({
      where: { id: sessionId }
    });
    expect(dbSession.verifiedCount).toBe(1);

    const scanRows = await prisma.verificationScan.count({
      where: { sessionId, assetId: asset.id }
    });
    expect(scanRows).toBe(2);
  }, 20_000);
});
