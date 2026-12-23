import { toNodeHandler } from "better-auth/node";
import cors from "cors";
import express, { type Express, type RequestHandler, type Router } from "express";
import helmet from "helmet";
import type { Pool } from "pg";
import { createAuditLogger, type AuditLogFn } from "./audit/auditService.js";
import { createKrGoAiGateway } from "./ai/gateway.js";
import { createAuth, type AppAuth } from "./auth/auth.js";
import { isValidRole } from "./auth/permissions.js";
import { parseEnv, type AppEnv } from "./config/env.js";
import { createLogger, createRequestLogger } from "./config/logger.js";
import { checkDbReadiness, createDbClient, type DbInstance } from "./db/index.js";
import { AppError, errorHandler } from "./middleware/errorHandler.js";
import { createAuthRateLimiter } from "./middleware/rateLimit.js";
import { requestIdMiddleware } from "./middleware/requestId.js";
import { requireAuth } from "./middleware/requireAuth.js";
import {
  createBillingSettingsRouter,
  createBillingSettingsService,
  type BillingSettingsService,
} from "./modules/billingSettings/module.js";
import { createClientsRouter } from "./modules/clients/routes.js";
import { createClientsService, type ClientsService } from "./modules/clients/service.js";
import { createDashboardRouter, createDashboardService, type DashboardService } from "./modules/dashboard/routes.js";
import { createFollowUpsRouter } from "./modules/followups/routes.js";
import { createFollowUpsService, type FollowUpScheduler, type FollowUpsService } from "./modules/followups/service.js";
import { createInvoicesRouter } from "./modules/invoices/routes.js";
import { createInvoicesService, type InvoicesService } from "./modules/invoices/service.js";
import { createPublicLeadsRouter, type PublicNotificationDispatcher } from "./modules/leads/publicRoutes.js";
import { createLeadsPipelineRouter } from "./modules/leads/routes.js";
import { createLeadsService, type LeadsService } from "./modules/leads/service.js";
import { createInvoicePaymentsRouter } from "./modules/payments/routes.js";
import { createPaymentsService, type PaymentsService } from "./modules/payments/service.js";
import { createAiRouter } from "./modules/ai/module.js";
import { createProfileEmailRouter, createProfileEmailService } from "./modules/profileEmail/module.js";
import { createRequestsRouter } from "./modules/requests/routes.js";
import { createRequestsService, type RequestsService } from "./modules/requests/service.js";
import { createTrashRouter, createTrashService, type TrashService } from "./modules/trash/module.js";
import { createLeadsRouter } from "./routes/leadsRouter.js";

export function getAllowedOrigins(rawEnv: Record<string, string | undefined> = process.env): string[] {
  const raw = rawEnv.CORS_ORIGIN || "";
  const configured = raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (configured.length > 0) {
    return configured;
  }

  if (rawEnv.NODE_ENV !== "production") {
    return ["http://localhost:5173", "http://127.0.0.1:5173"];
  }

  return [];
}

export interface AppServicesOverrides {
  clients?: ClientsService;
  requests?: RequestsService;
  leads?: LeadsService;
  followups?: FollowUpsService;
  invoices?: InvoicesService;
  payments?: PaymentsService;
  billingSettings?: BillingSettingsService;
  trash?: TrashService;
  dashboard?: DashboardService;
}

export interface CreateAppOptions {
  env?: AppEnv;
  db?: DbInstance | null;
  pool?: Pool | null;
  auth?: AppAuth;
  auditLog?: AuditLogFn;
  checkReadiness?: () => Promise<{ ok: boolean }>;
  leadsRouter?: Router;
  services?: AppServicesOverrides;
  notificationDispatcher?: PublicNotificationDispatcher;
  followUpScheduler?: FollowUpScheduler;
  extraRouteSetup?: (app: Express) => void;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const env = options.env ?? parseEnv(process.env);
  const logger = createLogger(env);
  const defaultDbClient =
    options.db !== undefined || options.pool !== undefined || (options.checkReadiness && options.auth)
      ? null
      : createDbClient(env);
  const activeDb = options.db !== undefined ? options.db : (defaultDbClient?.db ?? null);
  const activePool = options.pool !== undefined ? options.pool : (defaultDbClient?.pool ?? null);

  const auditLog =
    options.auditLog ??
    createAuditLogger({
      db: activeDb,
      logger,
    });
  const auth =
    options.auth ??
    createAuth({
      env,
      db: activeDb,
      auditLog,
    });

  const app = express();

  app.set("trust proxy", env.NODE_ENV === "production" ? 1 : false);
  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          return callback(null, true);
        }
        const allowedOrigins = options.env
          ? env.CORS_ORIGINS
          : getAllowedOrigins(process.env);
        if (allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error("Origin not allowed by CORS"));
      },
      credentials: true,
    })
  );
  app.use(createRequestLogger(logger, env) as unknown as RequestHandler);

  if (env.NODE_ENV !== "test") {
    app.use("/api/auth/sign-in", createAuthRateLimiter());
  }

  // Better Auth handler MUST be mounted before express.json() for Express 5 stream compatibility.
  app.all("/api/auth/*splat", toNodeHandler(auth));

  app.use(express.json({ limit: "10kb" }));

  // Liveness check — process-only, never depends on database availability or authentication
  app.get("/health", (req, res) => {
    res.status(200).json({
      success: true,
      status: "ok",
      uptimeSeconds: Math.floor(process.uptime()),
      requestId: req.requestId,
    });
  });

  // Readiness check — strictly read-only SELECT 1 connectivity check, no schema mutation
  app.get("/ready", async (req, res) => {
    const check = options.checkReadiness
      ? await options.checkReadiness()
      : await checkDbReadiness(activePool);

    if (!check.ok) {
      return res.status(503).json({
        success: false,
        status: "not_ready",
        db: "disconnected",
        requestId: req.requestId,
      });
    }

    return res.status(200).json({
      success: true,
      status: "ready",
      db: "connected",
      requestId: req.requestId,
    });
  });

  const authMiddleware = requireAuth(auth, { auditLog });

  // Protected safe identity endpoint returning role for authenticated user
  app.get("/api/v1/auth/me", authMiddleware, (req, res, next) => {
    const user = req.authUser!;
    if (!isValidRole(user.role)) {
      return next(new AppError(403, "FORBIDDEN", "Invalid user role"));
    }

    res.status(200).json({
      authenticated: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
      requestId: req.requestId,
    });
  });

  // Protected session verification endpoint
  app.get("/api/v1/auth/session", authMiddleware, (req, res) => {
    res.status(200).json({
      success: true,
      data: {
        user: req.authUser,
        session: req.authSession,
      },
      requestId: req.requestId,
    });
  });

  // Webhook placeholder (disabled until verified webhook integration in later phases)
  app.post("/webhook", (req, res) => {
    res.status(501).json({
      success: false,
      error: {
        code: "NOT_IMPLEMENTED",
        message: "Webhook ingestion is not enabled yet.",
      },
      requestId: req.requestId,
    });
  });

  // KrGo 2.0 Public & Authenticated Module APIs
  const clientsService = options.services?.clients ?? createClientsService(activeDb, auditLog);
  const requestsService = options.services?.requests ?? createRequestsService(activeDb, auditLog);
  const leadsService = options.services?.leads ?? createLeadsService(activeDb, auditLog);
  const followUpsService =
    options.services?.followups ??
    createFollowUpsService(activeDb, auditLog, options.followUpScheduler);
  const invoicesService = options.services?.invoices ?? createInvoicesService(activeDb, auditLog);
  const paymentsService = options.services?.payments ?? createPaymentsService(activeDb, auditLog);
  const billingSettingsService =
    options.services?.billingSettings ?? createBillingSettingsService(activeDb, auditLog);
  const trashService = options.services?.trash ?? createTrashService(activeDb, auditLog);
  const dashboardService = options.services?.dashboard ?? createDashboardService(activeDb);
  const profileEmailService = createProfileEmailService(activeDb, env, auditLog);
  const aiGateway = createKrGoAiGateway(env);

  app.use(
    "/api/v1/public",
    createPublicLeadsRouter(leadsService, {
      notificationDispatcher: options.notificationDispatcher,
    })
  );
  app.use("/api/v1/dashboard", createDashboardRouter(dashboardService, authMiddleware));
  app.use("/api/v1/clients", createClientsRouter(clientsService, authMiddleware));
  app.use("/api/v1/requests", createRequestsRouter(requestsService, authMiddleware));
  app.use("/api/v1/leads", createLeadsPipelineRouter(leadsService, authMiddleware));
  app.use("/api/v1/follow-ups", createFollowUpsRouter(followUpsService, authMiddleware));
  app.use("/api/v1/invoices", createInvoicesRouter(invoicesService, authMiddleware));
  app.use("/api/v1/invoices", createInvoicePaymentsRouter(paymentsService, authMiddleware));
  app.use(
    "/api/v1/billing-settings",
    createBillingSettingsRouter(billingSettingsService, authMiddleware)
  );
  app.use("/api/v1/trash", createTrashRouter(trashService, authMiddleware));
  app.use("/api/v1/profile", createProfileEmailRouter(profileEmailService, authMiddleware));
  app.use(
    "/api/v1/ai",
    createAiRouter({
      db: activeDb,
      env,
      gateway: aiGateway,
      emailService: profileEmailService,
      auditLog,
      authMiddleware,
    })
  );

  // Preserve existing /api/leads JS route using shared pool (no duplicate pg.Pool creation)
  app.use(
    options.leadsRouter ??
      createLeadsRouter({
        query: activePool ? (text: string, params: unknown[]) => activePool.query(text, params) : undefined,
      })
  );

  if (options.extraRouteSetup) {
    options.extraRouteSetup(app);
  }

  // API-only root route (frontend SPA is hosted separately on Vercel)
  app.get("/", (req, res) => {
    res.status(200).json({
      success: true,
      service: "krgo-api",
      status: "ok",
      health: "/health",
      ready: "/ready",
      requestId: req.requestId,
    });
  });

  app.use((req, res) => {
    return res.status(404).json({
      success: false,
      error: {
        code: "NOT_FOUND",
        message: `Route not found: ${req.originalUrl}`,
      },
      requestId: req.requestId,
    });
  });

  app.use(errorHandler);

  return app;
}
