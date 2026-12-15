import { PrismaClient, Prisma } from '@prisma/client';
import argon2 from 'argon2';
import { config as loadEnv } from 'dotenv';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

loadEnv({ path: resolve(process.cwd(), '..', '.env') });
loadEnv({ path: resolve(process.cwd(), '.env'), override: true });

const prisma = new PrismaClient();
const DEMO_PASSWORD = 'CampusTrack@2026';

function publicToken(): string {
  return randomBytes(24).toString('base64url');
}

function date(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

async function main() {
  if ((await prisma.user.count()) > 0) {
    console.log('CampusTrack already contains data. Use `npm run db:reset` for a fresh demo database.');
    return;
  }

  const passwordHash = await argon2.hash(DEMO_PASSWORD, {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1
  });

  const [cse, ece, mech, library, administration] = await Promise.all([
    prisma.department.create({ data: { name: 'Computer Science', code: 'CSE', description: 'Computing labs and classrooms' } }),
    prisma.department.create({ data: { name: 'Electronics', code: 'ECE', description: 'Electronics and embedded systems' } }),
    prisma.department.create({ data: { name: 'Mechanical Engineering', code: 'MECH', description: 'Workshops and mechanical labs' } }),
    prisma.department.create({ data: { name: 'Central Library', code: 'LIB', description: 'Library equipment and reading rooms' } }),
    prisma.department.create({ data: { name: 'Administration', code: 'ADM', description: 'Administrative offices' } })
  ]);

  const [laptop, projector, furniture, network, lab, camera] = await Promise.all([
    prisma.assetCategory.create({ data: { name: 'Laptop', codePrefix: 'LAP', description: 'Staff and lab laptops' } }),
    prisma.assetCategory.create({ data: { name: 'Projector', codePrefix: 'PROJ', description: 'Shared presentation equipment' } }),
    prisma.assetCategory.create({ data: { name: 'Furniture', codePrefix: 'FURN', description: 'Desks, chairs and storage' } }),
    prisma.assetCategory.create({ data: { name: 'Network Equipment', codePrefix: 'NET', description: 'Switches, routers and access points' } }),
    prisma.assetCategory.create({ data: { name: 'Laboratory Equipment', codePrefix: 'LAB', description: 'Lab kits and instruments' } }),
    prisma.assetCategory.create({ data: { name: 'Camera', codePrefix: 'CAM', description: 'Photo and video equipment' } })
  ]);

  const admin = await prisma.user.create({
    data: {
      fullName: 'Ananya Rao',
      email: 'admin@campustrack.local',
      phone: '+919800000001',
      employeeId: 'ADMIN-001',
      role: 'ADMIN',
      accountStatus: 'ACTIVE',
      passwordHash,
      emailVerifiedAt: new Date(),
      phoneVerifiedAt: new Date(),
      recoveryEmail: 'admin.recovery@campustrack.local',
      recoveryPhone: '+919800000011',
      recoveryVerifiedAt: new Date(),
      lastLoginAt: new Date()
    }
  });
  const headCse = await prisma.user.create({
    data: {
      fullName: 'Rahul Menon',
      email: 'head.cse@campustrack.local',
      phone: '+919800000002',
      employeeId: 'CSE-HEAD-001',
      role: 'DEPARTMENT_HEAD',
      departmentId: cse.id,
      accountStatus: 'ACTIVE',
      passwordHash,
      emailVerifiedAt: new Date(),
      phoneVerifiedAt: new Date(),
      lastLoginAt: new Date()
    }
  });
  const headEce = await prisma.user.create({
    data: {
      fullName: 'Meera Iyer',
      email: 'head.ece@campustrack.local',
      phone: '+919800000003',
      employeeId: 'ECE-HEAD-001',
      role: 'DEPARTMENT_HEAD',
      departmentId: ece.id,
      accountStatus: 'ACTIVE',
      passwordHash,
      emailVerifiedAt: new Date(),
      phoneVerifiedAt: new Date(),
      lastLoginAt: new Date()
    }
  });
  const staff = await prisma.user.create({
    data: {
      fullName: 'Shafeez Ahmed',
      email: 'staff@campustrack.local',
      phone: '+919800000004',
      employeeId: 'CSE-STAFF-001',
      role: 'STAFF',
      departmentId: cse.id,
      accountStatus: 'ACTIVE',
      passwordHash,
      emailVerifiedAt: new Date(),
      phoneVerifiedAt: new Date(),
      lastLoginAt: new Date()
    }
  });
  const priya = await prisma.user.create({
    data: {
      fullName: 'Priya Nair',
      email: 'priya@campustrack.local',
      phone: '+919800000005',
      employeeId: 'CSE-STAFF-002',
      role: 'STAFF',
      departmentId: cse.id,
      accountStatus: 'ACTIVE',
      passwordHash,
      emailVerifiedAt: new Date(),
      phoneVerifiedAt: new Date(),
      lastLoginAt: new Date()
    }
  });
  const arjun = await prisma.user.create({
    data: {
      fullName: 'Arjun Das',
      email: 'arjun@campustrack.local',
      phone: '+919800000006',
      employeeId: 'ECE-STAFF-001',
      role: 'STAFF',
      departmentId: ece.id,
      accountStatus: 'ACTIVE',
      passwordHash,
      emailVerifiedAt: new Date(),
      phoneVerifiedAt: new Date(),
      lastLoginAt: new Date()
    }
  });

  await prisma.employeeRecord.createMany({
    data: [
      { employeeId: staff.employeeId!, fullName: staff.fullName, departmentId: cse.id, email: staff.email, phone: staff.phone, approvedByUserId: admin.id, approvedAt: new Date() },
      { employeeId: priya.employeeId!, fullName: priya.fullName, departmentId: cse.id, email: priya.email, phone: priya.phone, approvedByUserId: admin.id, approvedAt: new Date() },
      { employeeId: arjun.employeeId!, fullName: arjun.fullName, departmentId: ece.id, email: arjun.email, phone: arjun.phone, approvedByUserId: admin.id, approvedAt: new Date() }
    ]
  });

  await prisma.registrationRequest.create({
    data: {
      fullName: 'Nandini Gupta',
      employeeId: 'CSE-STAFF-003',
      requestedRole: 'STAFF',
      departmentId: cse.id,
      email: 'nandini@campustrack.local',
      phone: '+919800000007',
      status: 'PENDING'
    }
  });

  await prisma.adminSetupCode.create({
    data: {
      codeHash: randomBytes(32).toString('hex'),
      label: 'Seed baseline',
      expiresAt: new Date(Date.now() + 60_000),
      consumedAt: new Date(),
      consumedByUserId: admin.id
    }
  });

  const assetInputs = [
    {
      assetCode: 'CSE-LAP-001',
      name: 'Dell Latitude 5440',
      categoryId: laptop.id,
      departmentId: cse.id,
      building: 'Main Block',
      room: 'CSE Lab 204',
      status: 'IN_USE' as const,
      purchaseDate: date('2025-06-12'),
      purchaseCost: new Prisma.Decimal('72000.00'),
      vendor: 'Dell India',
      manufacturer: 'Dell',
      model: 'Latitude 5440',
      serialNumber: 'DL-CSE-5440-001',
      description: 'Staff laptop with 16 GB RAM.',
      isBookable: false
    },
    {
      assetCode: 'CSE-LAP-002',
      name: 'Lenovo ThinkPad E14',
      categoryId: laptop.id,
      departmentId: cse.id,
      building: 'Main Block',
      room: 'CSE Lab 205',
      status: 'IN_USE' as const,
      purchaseDate: date('2025-07-03'),
      purchaseCost: new Prisma.Decimal('68500.00'),
      vendor: 'Lenovo',
      manufacturer: 'Lenovo',
      model: 'ThinkPad E14',
      serialNumber: 'LN-CSE-E14-002',
      description: 'Staff laptop for project work.',
      isBookable: false
    },
    {
      assetCode: 'CSE-LAP-003',
      name: 'HP EliteBook 840',
      categoryId: laptop.id,
      departmentId: cse.id,
      building: 'Main Block',
      room: 'CSE Lab 206',
      status: 'IN_USE' as const,
      purchaseDate: date('2025-08-20'),
      purchaseCost: new Prisma.Decimal('79000.00'),
      vendor: 'HP',
      manufacturer: 'HP',
      model: 'EliteBook 840',
      serialNumber: 'HP-CSE-840-003',
      description: 'Shared project laptop.',
      isBookable: false
    },
    {
      assetCode: 'CSE-LAP-004',
      name: 'Asus ExpertBook B1',
      categoryId: laptop.id,
      departmentId: cse.id,
      building: 'Main Block',
      room: 'CSE Store',
      status: 'IN_STORE' as const,
      purchaseDate: date('2026-01-08'),
      purchaseCost: new Prisma.Decimal('55000.00'),
      vendor: 'Asus',
      manufacturer: 'Asus',
      model: 'ExpertBook B1',
      serialNumber: 'AS-CSE-B1-004',
      description: 'Spare laptop in the department store.',
      isBookable: false
    },
    {
      assetCode: 'CSE-PROJ-001',
      name: 'Epson EB-X51 Projector',
      categoryId: projector.id,
      departmentId: cse.id,
      building: 'Main Block',
      room: 'Seminar Hall',
      status: 'IN_STORE' as const,
      purchaseDate: date('2025-02-14'),
      purchaseCost: new Prisma.Decimal('48000.00'),
      vendor: 'Epson',
      manufacturer: 'Epson',
      model: 'EB-X51',
      serialNumber: 'EP-CSE-X51-001',
      description: 'Portable projector for seminars and workshops.',
      isBookable: true
    },
    {
      assetCode: 'CSE-CAM-001',
      name: 'Sony Alpha 6400',
      categoryId: camera.id,
      departmentId: cse.id,
      building: 'Media Room',
      room: 'Media Room 1',
      status: 'IN_STORE' as const,
      purchaseDate: date('2025-03-21'),
      purchaseCost: new Prisma.Decimal('84000.00'),
      vendor: 'Sony',
      manufacturer: 'Sony',
      model: 'Alpha 6400',
      serialNumber: 'SN-CSE-A6400-001',
      description: 'Camera kit for event coverage.',
      isBookable: true
    },
    {
      assetCode: 'CSE-FURN-001',
      name: 'Steel Storage Cabinet',
      categoryId: furniture.id,
      departmentId: cse.id,
      building: 'Main Block',
      room: 'CSE Office',
      status: 'IN_USE' as const,
      purchaseDate: date('2024-11-05'),
      purchaseCost: new Prisma.Decimal('12500.00'),
      vendor: 'Godrej',
      description: 'Lockable records cabinet.',
      isBookable: false
    },
    {
      assetCode: 'ECE-LAB-001',
      name: 'Digital Oscilloscope',
      categoryId: lab.id,
      departmentId: ece.id,
      building: 'ECE Block',
      room: 'Electronics Lab 1',
      status: 'IN_USE' as const,
      purchaseDate: date('2025-01-17'),
      purchaseCost: new Prisma.Decimal('43000.00'),
      vendor: 'Rigol',
      manufacturer: 'Rigol',
      model: 'DS1102Z-E',
      serialNumber: 'RG-ECE-OSC-001',
      description: '100 MHz digital oscilloscope.',
      isBookable: true
    },
    {
      assetCode: 'ECE-NET-001',
      name: 'Cisco 24-Port Switch',
      categoryId: network.id,
      departmentId: ece.id,
      building: 'ECE Block',
      room: 'Network Rack',
      status: 'UNDER_REPAIR' as const,
      purchaseDate: date('2024-09-09'),
      purchaseCost: new Prisma.Decimal('23500.00'),
      vendor: 'Cisco',
      manufacturer: 'Cisco',
      model: 'SG350-24',
      serialNumber: 'CS-ECE-SW-001',
      description: 'Lab access switch under repair.',
      isBookable: false
    },
    {
      assetCode: 'MECH-LAB-001',
      name: 'Bench Drill Machine',
      categoryId: lab.id,
      departmentId: mech.id,
      building: 'Workshop',
      room: 'Machine Shop',
      status: 'IN_STORE' as const,
      purchaseDate: date('2023-12-02'),
      purchaseCost: new Prisma.Decimal('31500.00'),
      vendor: 'Bosch',
      manufacturer: 'Bosch',
      model: 'GBM 50',
      serialNumber: 'BS-MECH-DR-001',
      description: 'Heavy-duty bench drill.',
      isBookable: false
    },
    {
      assetCode: 'LIB-LAP-001',
      name: 'Library Research Laptop',
      categoryId: laptop.id,
      departmentId: library.id,
      building: 'Library',
      room: 'Digital Reading Room',
      status: 'IN_USE' as const,
      purchaseDate: date('2025-05-10'),
      purchaseCost: new Prisma.Decimal('61000.00'),
      vendor: 'Acer',
      manufacturer: 'Acer',
      model: 'Aspire 5',
      serialNumber: 'AC-LIB-001',
      description: 'Laptop for library catalogue work.',
      isBookable: false
    },
    {
      assetCode: 'ADM-PROJ-001',
      name: 'BenQ Meeting Projector',
      categoryId: projector.id,
      departmentId: administration.id,
      building: 'Administration',
      room: 'Board Room',
      status: 'IN_USE' as const,
      purchaseDate: date('2025-10-01'),
      purchaseCost: new Prisma.Decimal('52000.00'),
      vendor: 'BenQ',
      manufacturer: 'BenQ',
      model: 'MH550',
      serialNumber: 'BQ-ADM-001',
      description: 'Board room projector.',
      isBookable: true
    }
  ];

  const assets: Array<{ id: string; assetCode: string; name: string; departmentId: string; categoryId: string; status: string }> = [];
  for (const input of assetInputs) {
    const asset = await prisma.asset.create({
      data: {
        ...input,
        publicToken: publicToken(),
        createdByUserId: admin.id
      }
    });
    assets.push({
      id: asset.id,
      assetCode: asset.assetCode,
      name: asset.name,
      departmentId: asset.departmentId,
      categoryId: asset.categoryId,
      status: asset.status
    });
    await prisma.assetHistory.create({
      data: {
        assetId: asset.id,
        eventType: 'REGISTERED',
        actorUserId: admin.id,
        toStatus: asset.status,
        departmentId: asset.departmentId,
        summary: `Asset ${asset.assetCode} registered`
      }
    });
  }

  const byCode = (code: string) => assets.find((asset) => asset.assetCode === code)!;

  await prisma.assetCodeCounter.createMany({
    data: [
      { departmentId: cse.id, categoryId: laptop.id, nextValue: 5 },
      { departmentId: cse.id, categoryId: projector.id, nextValue: 2 },
      { departmentId: cse.id, categoryId: camera.id, nextValue: 2 },
      { departmentId: cse.id, categoryId: furniture.id, nextValue: 2 },
      { departmentId: ece.id, categoryId: lab.id, nextValue: 2 },
      { departmentId: ece.id, categoryId: network.id, nextValue: 2 },
      { departmentId: mech.id, categoryId: lab.id, nextValue: 2 },
      { departmentId: library.id, categoryId: laptop.id, nextValue: 2 },
      { departmentId: administration.id, categoryId: projector.id, nextValue: 2 }
    ]
  });

  const assignmentData = [
    { code: 'CSE-LAP-001', userId: staff.id, by: headCse.id, date: '2025-06-15' },
    { code: 'CSE-LAP-002', userId: priya.id, by: headCse.id, date: '2025-07-08' },
    { code: 'CSE-LAP-003', userId: priya.id, by: admin.id, date: '2025-08-22' },
    { code: 'CSE-FURN-001', userId: staff.id, by: headCse.id, date: '2024-11-07' },
    { code: 'ECE-LAB-001', userId: arjun.id, by: headEce.id, date: '2025-01-20' },
    { code: 'LIB-LAP-001', userId: admin.id, by: admin.id, date: '2025-05-12' },
    { code: 'ADM-PROJ-001', userId: admin.id, by: admin.id, date: '2025-10-03' }
  ];
  for (const item of assignmentData) {
    const asset = byCode(item.code);
    const assignment = await prisma.assetAssignment.create({
      data: {
        assetId: asset.id,
        departmentId: asset.departmentId,
        assignedToUserId: item.userId,
        assignedByUserId: item.by,
        assignedAt: date(item.date),
        handoverConfirmedAt: date(item.date),
        handoverConfirmedByUserId: item.userId
      }
    });
    await prisma.assetHistory.create({
      data: {
        assetId: asset.id,
        eventType: 'ASSIGNED',
        actorUserId: item.by,
        fromStatus: 'IN_STORE',
        toStatus: 'IN_USE',
        departmentId: asset.departmentId,
        assignedToUserId: item.userId,
        summary: `Assigned to ${item.userId === staff.id ? staff.fullName : item.userId === priya.id ? priya.fullName : item.userId === arjun.id ? arjun.fullName : item.userId === headCse.id ? headCse.fullName : headEce.fullName}`,
        metadata: { assignmentId: assignment.id }
      }
    });
  }

  const laptopThree = byCode('CSE-LAP-003');
  await prisma.assetTransferRequest.create({
    data: {
      assetId: laptopThree.id,
      requestedByUserId: priya.id,
      currentHolderUserId: priya.id,
      targetUserId: staff.id,
      targetDepartmentId: cse.id,
      reason: 'Shafeez needs this laptop for the accreditation report.',
      status: 'REQUESTED'
    }
  });

  await prisma.assetReservation.createMany({
    data: [
      {
        assetId: byCode('CSE-PROJ-001').id,
        requestedByUserId: staff.id,
        departmentId: cse.id,
        purpose: 'Department seminar presentation',
        startAt: new Date(Date.now() + 2 * 86_400_000),
        endAt: new Date(Date.now() + 3 * 86_400_000),
        status: 'APPROVED',
        approvedByUserId: headCse.id,
        approvedAt: new Date()
      },
      {
        assetId: byCode('CSE-CAM-001').id,
        requestedByUserId: priya.id,
        departmentId: cse.id,
        purpose: 'Annual day photography',
        startAt: new Date(Date.now() + 7 * 86_400_000),
        endAt: new Date(Date.now() + 8 * 86_400_000),
        status: 'REQUESTED'
      },
      {
        assetId: byCode('ECE-LAB-001').id,
        requestedByUserId: arjun.id,
        departmentId: ece.id,
        purpose: 'Embedded systems lab session',
        startAt: new Date(Date.now() + 4 * 86_400_000),
        endAt: new Date(Date.now() + 5 * 86_400_000),
        status: 'CANCELLED',
        cancelledAt: new Date()
      }
    ]
  });

  await prisma.procurementRequest.createMany({
    data: [
      {
        requestNumber: 'PR-2026-0001',
        requestType: 'NEW_PURCHASE',
        departmentId: cse.id,
        requestedByUserId: staff.id,
        categoryId: laptop.id,
        quantity: 2,
        reason: 'Additional laptops for the new AI lab batch.',
        priority: 'HIGH',
        estimatedCost: new Prisma.Decimal('128000.00'),
        status: 'SUBMITTED'
      },
      {
        requestNumber: 'PR-2026-0002',
        requestType: 'REPLACEMENT',
        departmentId: ece.id,
        requestedByUserId: arjun.id,
        categoryId: network.id,
        quantity: 1,
        reason: 'Replace the failed lab switch.',
        priority: 'URGENT',
        estimatedCost: new Prisma.Decimal('26000.00'),
        existingAssetId: byCode('ECE-NET-001').id,
        status: 'DEPARTMENT_APPROVED',
        departmentReviewedByUserId: headEce.id,
        departmentReviewedAt: new Date()
      }
    ]
  });

  await prisma.warrantyRecord.createMany({
    data: [
      {
        assetId: byCode('CSE-LAP-001').id,
        vendor: 'Dell India',
        warrantyStart: date('2025-06-12'),
        warrantyEnd: date('2028-06-11'),
        serviceProvider: 'Dell ProSupport',
        serviceContractRef: 'DELL-PS-2025-001',
        serviceContractDetails: 'Next-business-day onsite support.',
        nextServiceAt: date('2026-12-20'),
        reminderDays: [30, 15, 7]
      },
      {
        assetId: byCode('CSE-PROJ-001').id,
        vendor: 'Epson',
        warrantyStart: date('2025-02-14'),
        warrantyEnd: date('2026-12-28'),
        serviceProvider: 'Epson Service Center',
        reminderDays: [30, 15, 7]
      },
      {
        assetId: byCode('ECE-NET-001').id,
        vendor: 'Cisco',
        warrantyStart: date('2024-09-09'),
        warrantyEnd: date('2026-09-08'),
        serviceProvider: 'Cisco Partner',
        serviceContractRef: 'CSC-2024-77',
        nextServiceAt: date('2026-12-15')
      }
    ]
  });

  const cseAssets = assets.filter((asset) => asset.departmentId === cse.id && asset.status !== 'DISPOSED');
  const verification = await prisma.verificationSession.create({
    data: {
      name: 'CSE Q4 physical verification',
      scope: 'DEPARTMENT',
      departmentId: cse.id,
      sessionDate: date('2026-12-10'),
      status: 'COMPLETED',
      createdByUserId: headCse.id,
      startedAt: date('2026-12-10'),
      completedAt: date('2026-12-11'),
      expectedCount: cseAssets.length,
      verifiedCount: Math.max(0, cseAssets.length - 1),
      notes: 'One laptop was temporarily off campus.'
    }
  });
  for (const asset of cseAssets) {
    await prisma.verificationExpectedAsset.create({
      data: { sessionId: verification.id, assetId: asset.id }
    });
  }
  for (const asset of cseAssets.slice(0, Math.max(0, cseAssets.length - 1))) {
    await prisma.verificationScan.create({
      data: {
        sessionId: verification.id,
        assetId: asset.id,
        scannedByUserId: staff.id,
        isWithinScope: true
      }
    });
  }
  await prisma.verificationScan.create({
    data: {
      sessionId: verification.id,
      assetId: byCode('ECE-LAB-001').id,
      scannedByUserId: staff.id,
      isWithinScope: false,
      note: 'Scanned outside department scope'
    }
  });

  await prisma.systemSetting.createMany({
    data: [
      { key: 'collegeName', value: 'CampusTrack College' },
      { key: 'collegeShortName', value: 'CampusTrack' },
      { key: 'supportEmail', value: 'support@campustrack.local' },
      { key: 'timezone', value: 'Asia/Kolkata' },
      { key: 'defaultReminderDays', value: [30, 15, 7] },
      { key: 'allowStaffReservations', value: true },
      { key: 'allowStaffProcurement', value: true }
    ]
  });

  await prisma.notification.createMany({
    data: [
      {
        userId: admin.id,
        type: 'APPROVAL',
        title: 'New account request',
        body: 'Nandini Gupta requested Staff access for Computer Science.',
        linkUrl: '/approvals'
      },
      {
        userId: headCse.id,
        type: 'TRANSFER',
        title: 'Transfer request pending',
        body: 'Priya Nair requested a transfer of CSE-LAP-003 to Shafeez Ahmed.',
        linkUrl: '/transfers'
      },
      {
        userId: staff.id,
        type: 'WARRANTY',
        title: 'Warranty reminder',
        body: 'Projector CSE-PROJ-001 warranty ends within 30 days.',
        linkUrl: '/warranty'
      },
      {
        userId: priya.id,
        type: 'RESERVATION',
        title: 'Reservation approved',
        body: 'The seminar hall projector booking is approved.',
        linkUrl: '/reservations'
      }
    ]
  });

  const auditEvents = [
    { actorUserId: admin.id, action: 'SEED_BASELINE_CREATED', entityType: 'System', summary: 'Demo baseline data created' },
    { actorUserId: admin.id, action: 'ASSET_CREATED', entityType: 'Asset', entityId: byCode('CSE-LAP-001').id, summary: 'Asset CSE-LAP-001 registered' },
    { actorUserId: headCse.id, action: 'ASSET_ASSIGNED', entityType: 'Asset', entityId: byCode('CSE-LAP-001').id, summary: 'CSE-LAP-001 assigned to Shafeez Ahmed' },
    { actorUserId: priya.id, action: 'TRANSFER_REQUESTED', entityType: 'Asset', entityId: laptopThree.id, summary: 'Transfer requested for CSE-LAP-003' },
    { actorUserId: headCse.id, action: 'VERIFICATION_COMPLETED', entityType: 'VerificationSession', entityId: verification.id, summary: 'CSE Q4 physical verification completed' }
  ];
  for (const event of auditEvents) {
    await prisma.auditLog.create({ data: event });
  }

  console.log('CampusTrack demo data seeded successfully.');
  console.log(`Demo password for every account: ${DEMO_PASSWORD}`);
  console.log('admin@campustrack.local (Admin)');
  console.log('head.cse@campustrack.local (Department Head, CSE)');
  console.log('head.ece@campustrack.local (Department Head, ECE)');
  console.log('staff@campustrack.local (Staff, CSE)');
  console.log('priya@campustrack.local (Staff, CSE)');
  console.log('arjun@campustrack.local (Staff, ECE)');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
