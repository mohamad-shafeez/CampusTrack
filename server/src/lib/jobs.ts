import { prisma } from './prisma';
import { logger } from '../utils/logger';
import { markOverdueReservations } from '../routes/reservations';
import { runWarrantyReminders } from '../routes/warranty';

export async function runScheduledJobs(): Promise<void> {
  try {
    const ran = await prisma.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<Array<{ locked: boolean }>>`
          SELECT pg_try_advisory_xact_lock(hashtext('campustrack:scheduled-jobs')) AS locked
        `;
        if (!rows[0]?.locked) {
          return false;
        }
        const overdue = await markOverdueReservations();
        const reminders = await runWarrantyReminders();
        logger.info({ overdue, reminders }, 'scheduled CampusTrack jobs completed');
        return true;
      },
      { maxWait: 5_000, timeout: 10 * 60_000 },
    );
    if (!ran) {
      logger.info('scheduled CampusTrack jobs skipped because another worker holds the lock');
    }
  } catch (error) {
    logger.error({ err: error }, 'scheduled CampusTrack jobs failed');
  }
}

export function startScheduledJobs(): NodeJS.Timeout {
  const timer = setInterval(() => {
    void runScheduledJobs();
  }, 24 * 60 * 60 * 1000);
  timer.unref();
  const initial = setTimeout(() => {
    void runScheduledJobs();
  }, 15_000);
  initial.unref();
  return timer;
}
