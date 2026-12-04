import { Queue } from "bullmq";
import { Redis } from "ioredis";
import type { Logger } from "pino";
import type { AppEnv } from "../config/env.js";
import type { FollowUpScheduler } from "../modules/followups/service.js";
import type { PublicNotificationDispatcher } from "../modules/leads/publicRoutes.js";

export const NOTIFICATIONS_QUEUE = "krgo-notifications";
export const FOLLOWUPS_QUEUE = "krgo-followups";

export type NotificationJobData =
  | {
      type: "LOG_NOTIFICATION";
      channel: string;
      recipient?: string | null;
      subject: string;
      metadata?: Record<string, unknown>;
    }
  | {
      type: "LEAD_SUBMITTED_EMAIL";
      name: string;
      email?: string | null;
      phone: string;
      company?: string | null;
      service?: string | null;
      dateLabel?: string | null;
      timeSlot?: string | null;
      message?: string | null;
      leadId: number;
      contactRequestId: string;
    };

export interface FollowUpDueJobData {
  type: "FOLLOW_UP_DUE";
  followUpId: string;
  dueAt: string;
}

export interface QueueRegistry {
  connection: Redis;
  notificationsQueue: Queue<NotificationJobData>;
  followUpsQueue: Queue<FollowUpDueJobData>;
  close(): Promise<void>;
}

export function createRedisConnection(redisUrl: string): Redis {
  return new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
  });
}

export function createQueueRegistry(
  env: Pick<AppEnv, "REDIS_URL">,
  logger: Logger
): QueueRegistry | null {
  if (!env.REDIS_URL) {
    logger.info("REDIS_URL not configured; background queues running in inline fallback mode.");
    return null;
  }

  const connection = createRedisConnection(env.REDIS_URL);
  connection.on("error", (err) => {
    logger.warn({ err: err.message }, "Valkey queue producer connection error");
  });
  const defaultJobOptions = {
    attempts: 4,
    backoff: {
      type: "exponential" as const,
      delay: 2000,
    },
    removeOnComplete: 100,
    removeOnFail: 200,
  };

  const notificationsQueue = new Queue<NotificationJobData>(NOTIFICATIONS_QUEUE, {
    connection,
    defaultJobOptions,
  });

  const followUpsQueue = new Queue<FollowUpDueJobData>(FOLLOWUPS_QUEUE, {
    connection,
    defaultJobOptions,
  });

  return {
    connection,
    notificationsQueue,
    followUpsQueue,
    async close() {
      await Promise.all([notificationsQueue.close(), followUpsQueue.close()]);
      await connection.quit();
    },
  };
}

export function createBullMqNotificationDispatcher(
  registry: QueueRegistry | null
): PublicNotificationDispatcher | undefined {
  if (!registry) return undefined;
  return {
    async dispatchLeadSubmitted(payload) {
      await registry.notificationsQueue.add("lead-submitted-email", {
        type: "LEAD_SUBMITTED_EMAIL",
        ...payload,
      });
    },
  };
}

export function createBullMqFollowUpScheduler(
  registry: QueueRegistry | null
): FollowUpScheduler | undefined {
  if (!registry) return undefined;
  return {
    async scheduleFollowUpDue(payload) {
      const dueMs = Date.parse(payload.dueAt);
      const delay = Number.isFinite(dueMs) ? Math.max(0, dueMs - Date.now()) : 0;
      await registry.followUpsQueue.add(
        "follow-up-due",
        {
          type: "FOLLOW_UP_DUE",
          followUpId: payload.followUpId,
          dueAt: payload.dueAt,
        },
        {
          delay,
          jobId: `follow-up-${payload.followUpId}-${Number.isFinite(dueMs) ? dueMs : "now"}`,
        }
      );
    },
  };
}
