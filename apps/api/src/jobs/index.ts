import { Cron } from 'croner'
import type { PrismaClient } from '../lib/prisma'
import type { Clock } from '../lib/clock'
import type { Notifier } from '../modules/push/notifier'
import type { ObjectStorage } from '../lib/storage'
import { runAppealOverdueJob } from './appeal-overdue'
import { runRetention } from './retention'
import { LEAVE_OVERDUE_CRON, runLeaveOverdueJob } from './leave-overdue'
import { runStaffEvalReminders, STAFF_EVAL_REMINDERS_CRON } from './staff-eval-reminders'

export const APPEAL_OVERDUE_CRON = '0 * * * *'
export const RETENTION_CRON = '30 0 * * *'
export const JOBS_TIMEZONE = 'Asia/Ho_Chi_Minh'

export type JobsDeps = {
  prisma: PrismaClient
  clock: Clock
  notifier: Notifier
  storage: ObjectStorage
  logger: {
    info(obj: unknown, msg?: string): void
    warn(obj: unknown, msg?: string): void
    error(obj: unknown, msg?: string): void
  }
}

/** Khởi động các job nền. */
export function startJobs(deps: JobsDeps): { jobs: Cron[]; stop(): void } {
  const jobs = [
    new Cron(
      APPEAL_OVERDUE_CRON,
      {
        name: 'appeal-overdue',
        timezone: JOBS_TIMEZONE,
        protect: true,
        catch: (e) => deps.logger.error({ err: e }, 'appeal-overdue failed')
      },
      async () => {
        await runAppealOverdueJob(deps)
      }
    ),
    new Cron(
      RETENTION_CRON,
      {
        name: 'retention',
        timezone: JOBS_TIMEZONE,
        protect: true,
        catch: (e) => deps.logger.error({ err: e }, 'retention failed')
      },
      async () => {
        await runRetention(deps)
      }
    ),
    new Cron(
      LEAVE_OVERDUE_CRON,
      {
        name: 'leave-overdue',
        timezone: JOBS_TIMEZONE,
        protect: true,
        catch: (e) => deps.logger.error({ err: e }, 'leave-overdue failed')
      },
      async () => {
        await runLeaveOverdueJob(deps)
      }
    ),
    new Cron(
      STAFF_EVAL_REMINDERS_CRON,
      {
        name: 'staff-eval-reminders',
        timezone: JOBS_TIMEZONE,
        protect: true,
        catch: (e) => deps.logger.error({ err: e }, 'staff-eval-reminders failed')
      },
      async () => {
        await runStaffEvalReminders(deps)
      }
    )
  ]
  return {
    jobs,
    stop() {
      for (const j of jobs) j.stop()
    }
  }
}
