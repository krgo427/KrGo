import dotenv from "dotenv";
import { createApp } from "./app.js";
import { createAuditLogger } from "./audit/auditService.js";
import { createAuth } from "./auth/auth.js";
import { parseEnv } from "./config/env.js";
import { createLogger } from "./config/logger.js";
import legacyPool from "./db.js";
import { checkDbReadiness, createDbClient } from "./db/index.js";
import {
  createBullMqFollowUpScheduler,
  createBullMqNotificationDispatcher,
  createQueueRegistry,
} from "./workers/queues.js";

dotenv.config();

const env = parseEnv(process.env);
const logger = createLogger(env);
const dbClient = createDbClient(env);

if (!env.DATABASE_URL) {
  logger.warn("DATABASE_URL is not configured; /ready will report not_ready until configured.");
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
  logger.info({ signal }, "Shutdown signal received; closing HTTP server, queues, and database pools");
  server.close(async () => {
    try {
      await Promise.all([
        queueRegistry?.close() ?? Promise.resolve(),
        dbClient.pool?.end() ?? Promise.resolve(),
        legacyPool?.end?.() ?? Promise.resolve(),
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
