import dotenv from "dotenv";
import { createApp } from "./app.js";
import { createAuditLogger } from "./audit/auditService.js";
import { createAuth } from "./auth/auth.js";
import { parseEnv } from "./config/env.js";
import { createLogger } from "./config/logger.js";
import { checkDbReadiness, createDbClient, describeDatabaseTarget } from "./db/index.js";
import {
  createBullMqFollowUpScheduler,
  createBullMqNotificationDispatcher,
  createQueueRegistry,
} from "./workers/queues.js";

dotenv.config();

const env = parseEnv(process.env);
const logger = createLogger(env);
const dbClient = createDbClient(env);

const dbTarget = describeDatabaseTarget(env.DATABASE_URL);
if (!dbTarget.configured) {
  logger.warn("DATABASE_URL is not configured; /ready will report not_ready until configured.");
} else {
  logger.info(
    {
      dbHost: dbTarget.host,
      dbPort: dbTarget.port,
      sslMode: env.DB_SSL_MODE,
      usesSessionPooler: dbTarget.usesSessionPooler,
    },
    "Database target configured"
  );
  if (dbTarget.usesSupabaseDirectHost && env.NODE_ENV === "production") {
    logger.warn(
      { dbHost: dbTarget.host },
      "DATABASE_URL uses Supabase direct IPv6 hostname; switch to IPv4 Session Pooler (*.pooler.supabase.com:5432) on Render to prevent ENETUNREACH."
    );
  }
}

const auditLog = createAuditLogger({
  db: dbClient.db,
  logger,
});

const auth = createAuth({
  env,
  db: dbClient.db,
  auditLog,
});

const queueRegistry = createQueueRegistry(env, logger);

const app = createApp({
  env,
  db: dbClient.db,
  pool: dbClient.pool,
  auth,
  auditLog,
  checkReadiness: () => checkDbReadiness(dbClient.pool),
  notificationDispatcher: createBullMqNotificationDispatcher(queueRegistry),
  followUpScheduler: createBullMqFollowUpScheduler(queueRegistry),
});

process.on("uncaughtException", (error) => {
  logger.fatal({ err: error }, "Uncaught exception");
});

process.on("unhandledRejection", (reason) => {
  logger.error({ err: reason }, "Unhandled promise rejection");
});

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, "Server running");
});

async function gracefulShutdown(signal: string): Promise<void> {
  logger.info({ signal }, "Shutdown signal received; closing HTTP server, queues, and database pool");
  server.close(async () => {
    try {
      await Promise.all([
        queueRegistry?.close() ?? Promise.resolve(),
        dbClient.pool?.end() ?? Promise.resolve(),
      ]);
    } catch (err) {
      logger.error({ err }, "Error closing server resources");
    }
    process.exit(0);
  });
}

process.on("SIGINT", () => {
  void gracefulShutdown("SIGINT");
});
process.on("SIGTERM", () => {
  void gracefulShutdown("SIGTERM");
});
