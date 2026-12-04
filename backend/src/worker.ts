import { Worker, type Job } from "bullmq";
import dotenv from "dotenv";
import { createAuditLogger } from "./audit/auditService.js";
import { parseEnv } from "./config/env.js";
import { createLogger } from "./config/logger.js";
import { createDbClient, describeDatabaseTarget } from "./db/index.js";
import { processFollowUpDueJob, processNotificationJob } from "./workers/processors.js";
import {
  createRedisConnection,
  FOLLOWUPS_QUEUE,
  NOTIFICATIONS_QUEUE,
  type FollowUpDueJobData,
  type NotificationJobData,
} from "./workers/queues.js";

dotenv.config();

const env = parseEnv(process.env);
const logger = createLogger(env);

if (!env.DATABASE_URL) {
  logger.fatal("DATABASE_URL is required to run KrGo worker.");
  process.exit(1);
}

if (!env.REDIS_URL) {
  logger.fatal("REDIS_URL is required to start BullMQ workers against Valkey/Redis.");
  process.exit(1);
}

const dbTarget = describeDatabaseTarget(env.DATABASE_URL);
logger.info(
  {
    dbHost: dbTarget.host,
    dbPort: dbTarget.port,
    sslMode: env.DB_SSL_MODE,
    usesSessionPooler: dbTarget.usesSessionPooler,
  },
  "Worker database target configured"
);
if (dbTarget.usesSupabaseDirectHost && env.NODE_ENV === "production") {
  logger.warn(
    { dbHost: dbTarget.host },
    "DATABASE_URL uses Supabase direct IPv6 hostname; switch to IPv4 Session Pooler (*.pooler.supabase.com:5432) on Render."
  );
}

const dbClient = createDbClient(env);
if (!dbClient.db || !dbClient.pool) {
  logger.fatal("Failed to initialize PostgreSQL connection for worker.");
  process.exit(1);
}

const auditLog = createAuditLogger({ db: dbClient.db, logger });
const workerConnection = createRedisConnection(env.REDIS_URL);
workerConnection.on("error", (err) => {
  logger.warn({ err: err.message }, "Valkey worker connection error");
});

async function runInstrumentedJob<T>(
  queueName: string,
  job: Job<T>,
  handler: () => Promise<unknown>
): Promise<unknown> {
  const startedAt = Date.now();
  const attempt = job.attemptsMade + 1;
  try {
    const result = await handler();
    logger.info(
      {
        jobId: job.id ?? null,
        queue: queueName,
        attempt,
        status: "completed",
        durationMs: Date.now() - startedAt,
      },
      "BullMQ job completed"
    );
    return result;
  } catch (err) {
    logger.error(
      {
        jobId: job.id ?? null,
        queue: queueName,
        attempt,
        status: "failed",
        durationMs: Date.now() - startedAt,
        error: err instanceof Error ? err.message : "Unknown worker error",
      },
      "BullMQ job execution threw error"
    );
    throw err;
  }
}

const notificationsWorker = new Worker<NotificationJobData>(
  NOTIFICATIONS_QUEUE,
  async (job) => {
    return runInstrumentedJob(NOTIFICATIONS_QUEUE, job, () =>
      processNotificationJob(job.data, { logger, auditLog })
    );
  },
  { connection: workerConnection, concurrency: 5 }
);

const followUpsWorker = new Worker<FollowUpDueJobData>(
  FOLLOWUPS_QUEUE,
  async (job) => {
    return runInstrumentedJob(FOLLOWUPS_QUEUE, job, () =>
      processFollowUpDueJob(job.data, {
        db: dbClient.db!,
        logger,
        auditLog,
      })
    );
  },
  { connection: workerConnection, concurrency: 3 }
);

notificationsWorker.on("failed", (job, err) => {
  logger.error(
    {
      jobId: job?.id ?? null,
      queue: NOTIFICATIONS_QUEUE,
      attempt: (job?.attemptsMade ?? 0) + 1,
      status: "failed_event",
      error: err.message,
    },
    "Notification job entered failed state"
  );
});

followUpsWorker.on("failed", (job, err) => {
  logger.error(
    {
      jobId: job?.id ?? null,
      queue: FOLLOWUPS_QUEUE,
      attempt: (job?.attemptsMade ?? 0) + 1,
      status: "failed_event",
      error: err.message,
    },
    "Follow-up job entered failed state"
  );
});

logger.info("KrGo BullMQ worker started for notifications and follow-ups queues");

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, "Shutting down KrGo worker");
  await Promise.all([notificationsWorker.close(), followUpsWorker.close()]);
  await workerConnection.quit();
  await dbClient.pool?.end();
  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
