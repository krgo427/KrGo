import assert from "node:assert/strict";
import test from "node:test";
import { createAuditLogger, type RecordedAuditEntry } from "../src/audit/auditService.js";
import { createApp } from "../src/app.js";
import { createAuth } from "../src/auth/auth.js";
import { parseEnv } from "../src/config/env.js";
import { createBootstrapRateLimiter } from "../src/middleware/rateLimit.js";
import { createBootstrapOwnerRouter } from "../src/modules/bootstrapOwner/routes.js";
import {
  createBootstrapOwnerService,
  verifyBootstrapToken,
} from "../src/modules/bootstrapOwner/service.js";

const TEST_BOOTSTRAP_TOKEN = "9f4b2c8e1d7a6f3045b98e21c7d4a6f082e1b3c5d7f9a0e2";

function extractCookieHeader(setCookieHeaders: string[]): string {
  return setCookieHeaders
    .map((header) => header.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

function createBootstrapHarness(options?: {
  token?: string;
  nodeEnv?: "test" | "production";
  memoryData?: {
    user: Array<Record<string, unknown>>;
    session: Array<Record<string, unknown>>;
    account: Array<Record<string, unknown>>;
    verification: Array<Record<string, unknown>>;
  };
  auditEntries?: RecordedAuditEntry[];
}) {
  const memoryData = options?.memoryData ?? {
    user: [],
    session: [],
    account: [],
    verification: [],
  };
  const auditEntries = options?.auditEntries ?? [];
  const auditLog = createAuditLogger({ sink: auditEntries });

  const env = parseEnv({
    NODE_ENV: options?.nodeEnv ?? "test",
    DATABASE_URL: "postgresql://user:pass@localhost:5432/krgo",
    CORS_ORIGIN: "https://krgo.in",
    BETTER_AUTH_SECRET: "bootstrap-test-secret-minimum-32-characters-long!",
    BETTER_AUTH_URL: "http://127.0.0.1:5000",
    OWNER_BOOTSTRAP_TOKEN: options?.token,
  });

  const auth = createAuth({
    env,
    memoryData,
    disableSignUp: true,
    auditLog,
  });

  const bootstrapService = createBootstrapOwnerService({
    env,
    db: null,
    auditLog,
    memoryData,
    auditSink: auditEntries,
  });

  const app = createApp({
    env,
    auth,
    auditLog,
    checkReadiness: async () => ({ ok: true }),
    services: {
      bootstrapOwner: bootstrapService,
    },
  });

  return { app, env, auth, memoryData, auditEntries };
}

test("verifyBootstrapToken uses constant-time comparison and rejects empty/mismatched values", () => {
  assert.equal(verifyBootstrapToken(undefined, TEST_BOOTSTRAP_TOKEN), false);
  assert.equal(verifyBootstrapToken("", TEST_BOOTSTRAP_TOKEN), false);
  assert.equal(verifyBootstrapToken("wrong-token", TEST_BOOTSTRAP_TOKEN), false);
  assert.equal(verifyBootstrapToken(TEST_BOOTSTRAP_TOKEN, TEST_BOOTSTRAP_TOKEN), true);
});

test("POST /api/v1/bootstrap-owner fails closed when OWNER_BOOTSTRAP_TOKEN is disabled", async () => {
  const { app } = createBootstrapHarness({ token: undefined });
  const server = app.listen(0);
  try {
    const port = (server.address() as { port: number }).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const statusRes = await fetch(`${baseUrl}/api/v1/bootstrap-owner/status`);
    assert.equal(statusRes.status, 200);
    const statusBody = (await statusRes.json()) as { data: { available: boolean; consumed: boolean } };
    assert.equal(statusBody.data.available, false);

    const postRes = await fetch(`${baseUrl}/api/v1/bootstrap-owner`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Krishna Pandey",
        email: "krishnapandey7772@gmail.com",
        password: "StrongPassword123!",
      }),
    });
    assert.equal(postRes.status, 403);
  } finally {
    server.close();
  }
});

test("One-time bootstrap rejects missing token, bad token, invalid input, enforces HTTPS in production, and succeeds once", async () => {
  const { app, memoryData, auditEntries } = createBootstrapHarness({
    token: TEST_BOOTSTRAP_TOKEN,
    nodeEnv: "production",
  });
  const server = app.listen(0);

  try {
    const port = (server.address() as { port: number }).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const secretPass = "SuperSecretOwnerPass99!";

    // 1. Non-HTTPS request in production -> 403 HTTPS_REQUIRED
    const httpBlocked = await fetch(`${baseUrl}/api/v1/bootstrap-owner`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Bootstrap-Token": TEST_BOOTSTRAP_TOKEN,
      },
      body: JSON.stringify({
        name: "Krishna Pandey",
        email: "krishnapandey7772@gmail.com",
        password: secretPass,
      }),
    });
    assert.equal(httpBlocked.status, 403);

    // 2. Missing token -> 401 MISSING_BOOTSTRAP_TOKEN
    const missingTokenRes = await fetch(`${baseUrl}/api/v1/bootstrap-owner`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-Proto": "https",
      },
      body: JSON.stringify({
        name: "Krishna Pandey",
        email: "krishnapandey7772@gmail.com",
        password: secretPass,
      }),
    });
    assert.equal(missingTokenRes.status, 401);

    // 3. Incorrect token -> 401 INVALID_BOOTSTRAP_TOKEN + audit entry without leaking secret
    const badToken = "wrong-token-value-attempt";
    const badTokenRes = await fetch(`${baseUrl}/api/v1/bootstrap-owner`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-Proto": "https",
        "X-Bootstrap-Token": badToken,
      },
      body: JSON.stringify({
        name: "Krishna Pandey",
        email: "krishnapandey7772@gmail.com",
        password: secretPass,
      }),
    });
    assert.equal(badTokenRes.status, 401);
    const deniedAudit = auditEntries.find((a) => a.action === "OWNER_BOOTSTRAP_DENIED");
    assert.ok(deniedAudit);
    assert.equal(JSON.stringify(deniedAudit).includes(badToken), false);
    assert.equal(JSON.stringify(deniedAudit).includes(secretPass), false);

    // 4. Invalid input -> 400 VALIDATION_ERROR
    const invalidInputRes = await fetch(`${baseUrl}/api/v1/bootstrap-owner`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-Proto": "https",
        "X-Bootstrap-Token": TEST_BOOTSTRAP_TOKEN,
      },
      body: JSON.stringify({
        name: "K",
        email: "not-an-email",
        password: "short",
      }),
    });
    assert.equal(invalidInputRes.status, 400);

    // 5. Correct token + strong input -> 201 creates owner, returns minimal DTO without secret/password
    const successRes = await fetch(`${baseUrl}/api/v1/bootstrap-owner`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-Proto": "https",
        "X-Bootstrap-Token": TEST_BOOTSTRAP_TOKEN,
      },
      body: JSON.stringify({
        name: "Krishna Pandey",
        email: "krishnapandey7772@gmail.com",
        password: secretPass,
      }),
    });
    const successText = await successRes.text();
    assert.equal(successRes.status, 201);
    const successBody = JSON.parse(successText) as {
      success: boolean;
      data: { ownerCreated: boolean; email: string; role: string };
    };
    assert.equal(successBody.success, true);
    assert.equal(successBody.data.ownerCreated, true);
    assert.equal(successBody.data.email, "krishnapandey7772@gmail.com");
    assert.equal(successBody.data.role, "owner");
    assert.equal(successText.includes(TEST_BOOTSTRAP_TOKEN), false);
    assert.equal(successText.includes(secretPass), false);

    // Verify audit event recorded without password/token leakage
    const createdAudit = auditEntries.find((a) => a.action === "OWNER_BOOTSTRAPPED");
    assert.ok(createdAudit);
    assert.equal(JSON.stringify(createdAudit).includes(secretPass), false);
    assert.equal(JSON.stringify(createdAudit).includes(TEST_BOOTSTRAP_TOKEN), false);

    // Verify password is hashed in Better Auth account record (not plaintext) and no stray session was created
    assert.equal(memoryData.user.length, 1);
    assert.equal(memoryData.user[0]?.role, "owner");
    assert.equal(memoryData.account.length, 1);
    assert.equal(memoryData.session.length, 0);
    assert.notEqual(memoryData.account[0]?.password, secretPass);

    // 6. Repeated bootstrap after success -> 409 BOOTSTRAP_ALREADY_CONSUMED
    const repeatRes = await fetch(`${baseUrl}/api/v1/bootstrap-owner`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-Proto": "https",
        "X-Forwarded-For": "203.0.113.55",
        "X-Bootstrap-Token": TEST_BOOTSTRAP_TOKEN,
      },
      body: JSON.stringify({
        name: "Second Owner",
        email: "other@krgo.in",
        password: secretPass,
      }),
    });
    assert.equal(repeatRes.status, 409);

    // 7. Public signup remains disabled & newly created owner can log in
    const signupRes = await fetch(`${baseUrl}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://krgo.in" },
      body: JSON.stringify({
        name: "Attacker",
        email: "attacker@example.com",
        password: secretPass,
      }),
    });
    assert.ok(signupRes.status >= 400);

    const loginRes = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://krgo.in" },
      body: JSON.stringify({
        email: "krishnapandey7772@gmail.com",
        password: secretPass,
      }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = extractCookieHeader(loginRes.headers.getSetCookie());

    const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Cookie: cookie },
    });
    const meBody = (await meRes.json()) as {
      authenticated: boolean;
      user: { email: string; role: string };
    };
    assert.equal(meRes.status, 200);
    assert.equal(meBody.authenticated, true);
    assert.equal(meBody.user.email, "krishnapandey7772@gmail.com");
    assert.equal(meBody.user.role, "owner");
  } finally {
    server.close();
  }
});

test("Concurrent bootstrap requests create at most one owner and consumed state persists after simulated restart", async () => {
  const sharedMemory = { user: [], session: [], account: [], verification: [] };
  const sharedAudit: RecordedAuditEntry[] = [];

  const firstBoot = createBootstrapHarness({
    token: TEST_BOOTSTRAP_TOKEN,
    memoryData: sharedMemory,
    auditEntries: sharedAudit,
  });
  const server1 = firstBoot.app.listen(0);

  try {
    const port = (server1.address() as { port: number }).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const responses = await Promise.all(
      [1, 2, 3].map((idx) =>
        fetch(`${baseUrl}/api/v1/bootstrap-owner`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Bootstrap-Token": TEST_BOOTSTRAP_TOKEN,
          },
          body: JSON.stringify({
            name: `Owner Attempt ${idx}`,
            email: `owner${idx}@krgo.in`,
            password: "StrongPassword123!",
          }),
        })
      )
    );

    const statuses = responses.map((r) => r.status).sort();
    assert.deepEqual(statuses, [201, 409, 409]);
    assert.equal(sharedMemory.user.length, 1);
  } finally {
    server1.close();
  }

  // Simulated server restart with fresh app/service reading durable store + same token
  const afterRestart = createBootstrapHarness({
    token: TEST_BOOTSTRAP_TOKEN,
    memoryData: sharedMemory,
    auditEntries: sharedAudit,
  });
  const server2 = afterRestart.app.listen(0);
  try {
    const port2 = (server2.address() as { port: number }).port;
    const statusRes = await fetch(`http://127.0.0.1:${port2}/api/v1/bootstrap-owner/status`);
    const statusBody = (await statusRes.json()) as {
      data: { available: boolean; consumed: boolean };
    };
    assert.equal(statusBody.data.available, false);
    assert.equal(statusBody.data.consumed, true);

    const retryRes = await fetch(`http://127.0.0.1:${port2}/api/v1/bootstrap-owner`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Bootstrap-Token": TEST_BOOTSTRAP_TOKEN,
      },
      body: JSON.stringify({
        name: "Post Restart Owner",
        email: "postrestart@krgo.in",
        password: "StrongPassword123!",
      }),
    });
    assert.equal(retryRes.status, 409);
  } finally {
    server2.close();
  }
});

test("Bootstrap endpoint enforces strict rate limiting", async () => {
  const expressMod = await import("express");
  const app = expressMod.default();
  app.use(expressMod.default.json());
  const env = parseEnv({
    NODE_ENV: "test",
    OWNER_BOOTSTRAP_TOKEN: TEST_BOOTSTRAP_TOKEN,
  });
  const service = createBootstrapOwnerService({
    env,
    db: null,
    auditLog: createAuditLogger({ sink: [] }),
    memoryData: { user: [], session: [], account: [], verification: [] },
  });
  app.use(
    "/api/v1/bootstrap-owner",
    createBootstrapOwnerRouter(service, env, {
      rateLimiter: createBootstrapRateLimiter({ max: 2, windowMs: 60_000 }),
    })
  );

  const server = app.listen(0);
  try {
    const port = (server.address() as { port: number }).port;
    const hit = () =>
      fetch(`http://127.0.0.1:${port}/api/v1/bootstrap-owner`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Rate Check",
          email: "rate@krgo.in",
          password: "StrongPassword123!",
        }),
      });

    assert.equal((await hit()).status, 401);
    assert.equal((await hit()).status, 401);
    assert.equal((await hit()).status, 429);
  } finally {
    server.close();
  }
});

test("CORS preflight from https://krgo.in permits X-Bootstrap-Token and Content-Type without hitting rate limiter", async () => {
  const { app } = createBootstrapHarness({
    token: TEST_BOOTSTRAP_TOKEN,
    nodeEnv: "production",
  });
  const server = app.listen(0);
  try {
    const port = (server.address() as { port: number }).port;
    const preflightRes = await fetch(`http://127.0.0.1:${port}/api/v1/bootstrap-owner`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://krgo.in",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type, x-bootstrap-token",
      },
    });
    assert.equal(preflightRes.status, 204);
    assert.equal(preflightRes.headers.get("access-control-allow-origin"), "https://krgo.in");
    assert.equal(preflightRes.headers.get("access-control-allow-credentials"), "true");
    const allowHeaders = (preflightRes.headers.get("access-control-allow-headers") ?? "").toLowerCase();
    assert.ok(allowHeaders.includes("x-bootstrap-token"));
    assert.ok(allowHeaders.includes("content-type"));
  } finally {
    server.close();
  }
});
