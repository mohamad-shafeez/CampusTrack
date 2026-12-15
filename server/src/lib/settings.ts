import { prisma } from './prisma';

export const defaultSettings: Record<string, unknown> = {
  collegeName: 'CampusTrack College',
  collegeShortName: 'CampusTrack',
  supportEmail: 'support@campustrack.local',
  timezone: 'Asia/Kolkata',
  defaultReminderDays: [30, 15, 7],
  allowStaffReservations: true,
  allowStaffProcurement: true
};

export async function readSystemSettings(): Promise<Record<string, unknown>> {
  const rows = await prisma.systemSetting.findMany();
  const result: Record<string, unknown> = { ...defaultSettings };
  for (const row of rows) {
    result[row.key] = row.value;
  }
  return result;
}

export async function settingEnabled(key: string, fallback = true): Promise<boolean> {
  const settings = await readSystemSettings();
  return typeof settings[key] === 'boolean' ? (settings[key] as boolean) : fallback;
}
