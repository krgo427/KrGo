import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { createApp } from "../src/app.js";
import { createAuth } from "../src/auth/auth.js";
import { parseEnv } from "../src/config/env.js";
import { checkDbReadiness } from "../src/db/index.js";
import { AppError } from "../src/middleware/errorHandler.js";

test("parseEnv rejects invalid PORT and non-postgres DATABASE_URL", () => {
  assert.throws(() => parseEnv({ PORT: "not-a-number" }), /Invalid environment configuration/);
  assert.throws(
    () => parseEnv({ DATABASE_URL: "mysql://localhost/krgo" }),
    /DATABASE_URL must be a postgres/
  );
});

test("parseEnv fails in production without DATABASE_URL, BETTER_AUTH_SECRET, or BETTER_AUTH_URL", () => {
  assert.throws(
    () =>
      parseEnv({
        NODE_ENV: "production",
        CORS_ORIGIN: "https://krgo.in",
        BETTER_AUTH_SECRET: "a".repeat(32),
        BETTER_AUTH_URL: "https://api.krgo.in",
      }),
    /DATABASE_URL is required in production/
  );

  assert.throws(
    () =>
      parseEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@localhost:5432/krgo",
        CORS_ORIGIN: "https://krgo.in",
        BETTER_AUTH_URL: "https://api.krgo.in",
      }),
    /BETTER_AUTH_SECRET is required in production/
  );

  assert.throws(
    () =>
      parseEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@localhost:5432/krgo",
        CORS_ORIGIN: "https://krgo.in",
        BETTER_AUTH_SECRET: "a".repeat(32),
      }),
    /BETTER_AUTH_URL is required in production/
  );
});

test("parseEnv fails in production with missing or wildcard CORS_ORIGIN", () => {
  assert.throws(
    () =>
      parseEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@localhost:5432/krgo",
        BETTER_AUTH_SECRET: "a".repeat(32),
        BETTER_AUTH_URL: "https://api.krgo.in",
      }),
    /CORS_ORIGIN must specify at least one allowed origin in production/
  );

  assert.throws(
    () =>
      parseEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@localhost:5432/krgo",
        BETTER_AUTH_SECRET: "a".repeat(32),
        BETTER_AUTH_URL: "https://api.krgo.in",
        CORS_ORIGIN: "*",
      }),
    /CORS_ORIGIN must not contain wildcard/
  );
});

test("parseEnv accepts valid production configuration", () => {
  const env = parseEnv({
    NODE_ENV: "production",
    PORT: "8080",
    DATABASE_URL: "postgresql://user:pass@db.example.com:5432/krgo",
    CORS_ORIGIN: "https://krgo.in, https://admin.krgo.in",
    BETTER_AUTH_SECRET: "s".repeat(32),
    BETTER_AUTH_URL: "https://api.krgo.in",
  });

  assert.equal(env.NODE_ENV, "production");
  assert.equal(env.PORT, 8080);
  assert.equal(env.DB_SSL_MODE, "require");
  assert.equal(env.BETTER_AUTH_URL, "https://api.krgo.in");
  assert.deepEqual(env.CORS_ORIGINS, ["https://krgo.in", "https://admin.krgo.in"]);
});

test("checkDbReadiness returns true on SELECT 1 success and false on failure/timeout", async () => {
  const healthyPool = {
    async query() {
      return { rows: [{ "?column?": 1 }] };
    },
  };
  const failingPool = {
    async query() {
      throw new Error("connection refused");
    },
  };

  assert.deepEqual(await checkDbReadiness(healthyPool), { ok: true });
  assert.deepEqual(await checkDbReadiness(failingPool), { ok: false });
  assert.deepEqual(await checkDbReadiness(null), { ok: false });
});

test("/health returns 200 without DB and includes X-Request-Id", async () => {
  const env = parseEnv({ NODE_ENV: "test" });
  const app = createApp({
    env,
    checkReadiness: async () => ({ ok: false }),
  });

  const server = app.listen(0);
  try {
    const port = (server.address() as { port: number }).port;
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    const body = (await res.json()) as {
      success: boolean;
      status: string;
      uptimeSeconds: number;
      requestId: string;
    };

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.status, "ok");
    assert.equal(typeof body.uptimeSeconds, "number");
    assert.ok(res.headers.get("x-request-id"));
    assert.equal(res.headers.get("x-request-id"), body.requestId);

    // Root route returns API JSON metadata cleanly without requiring frontend dist/index.html
    const rootRes = await fetch(`http://127.0.0.1:${port}/`);
    const rootBody = (await rootRes.json()) as { success: boolean; service: string; status: string };
    assert.equal(rootRes.status, 200);
    assert.equal(rootBody.success, true);
    assert.equal(rootBody.service, "krgo-api");

    const missingRes = await fetch(`http://127.0.0.1:${port}/non-existent-page`);
    assert.equal(missingRes.status, 404);
  } finally {
    server.close();
  }
});

test("/health reuses safe incoming X-Request-Id and rejects unsafe header values", async () => {
  const env = parseEnv({ NODE_ENV: "test" });
  const app = createApp({
    env,
    checkReadiness: async () => ({ ok: true }),
  });

  const server = app.listen(0);
  try {
    const port = (server.address() as { port: number }).port;

    const validRes = await fetch(`http://127.0.0.1:${port}/health`, {
      headers: { "X-Request-Id": "req_12345678" },
    });
    assert.equal(validRes.headers.get("x-request-id"), "req_12345678");

    const unsafeRes = await fetch(`http://127.0.0.1:${port}/health`, {
      headers: { "X-Request-Id": "bad header with spaces!" },
    });
    assert.notEqual(unsafeRes.headers.get("x-request-id"), "bad header with spaces!");
    assert.ok(unsafeRes.headers.get("x-request-id"));
  } finally {
    server.close();
  }
});

test("/ready returns 200 when DB is connected and 503 when DB is disconnected", async () => {
  const env = parseEnv({ NODE_ENV: "test" });
  let isDbUp = true;

  const app = createApp({
    env,
    checkReadiness: async () => ({ ok: isDbUp }),
  });

  const server = app.listen(0);
  try {
    const port = (server.address() as { port: number }).port;

    const okRes = await fetch(`http://127.0.0.1:${port}/ready`);
    const okBody = (await okRes.json()) as { success: boolean; status: string; db: string };
    assert.equal(okRes.status, 200);
    assert.equal(okBody.success, true);
    assert.equal(okBody.status, "ready");
    assert.equal(okBody.db, "connected");

    isDbUp = false;
    const failRes = await fetch(`http://127.0.0.1:${port}/ready`);
    const failBody = (await failRes.json()) as {
      success: boolean;
      status: string;
      db: string;
      requestId: string;
    };
    assert.equal(failRes.status, 503);
    assert.equal(failBody.success, false);
    assert.equal(failBody.status, "not_ready");
    assert.equal(failBody.db, "disconnected");
    assert.ok(failBody.requestId);
  } finally {
    server.close();
  }
});

test("errorHandler normalizes errors, includes requestId, and never leaks internal details", async () => {
  const env = parseEnv({
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://u:secretpass@db:5432/krgo",
    CORS_ORIGIN: "https://krgo.in",
    BETTER_AUTH_SECRET: "p".repeat(32),
    BETTER_AUTH_URL: "https://api.krgo.in",
  });
  const auth = createAuth({
    env,
    memoryData: { user: [], session: [], account: [], verification: [] },
  });
  const app = createApp({
    env,
    auth,
    checkReadiness: async () => ({ ok: true }),
    leadsRouter: express.Router(),
    extraRouteSetup(targetApp) {
      targetApp.get("/api/test-internal-error", () => {
        throw new Error("SELECT * FROM users failed at /var/app/secret/db.ts password=secretpass");
      });
      targetApp.get("/api/test-app-error", () => {
        throw new AppError(422, "UNPROCESSABLE", "Invalid input");
      });
    },
  });

  const server = app.listen(0);
  try {
    const port = (server.address() as { port: number }).port;

    const errRes = await fetch(`http://127.0.0.1:${port}/api/test-internal-error`);
    const errText = await errRes.text();
    const errBody = JSON.parse(errText) as {
      success: boolean;
      error: { code: string; message: string };
      requestId: string;
    };

    assert.equal(errRes.status, 500);
    assert.equal(errBody.success, false);
    assert.equal(errBody.error.code, "INTERNAL_ERROR");
    assert.equal(errBody.error.message, "Internal server error");
    assert.ok(errBody.requestId);
    assert.equal(errText.includes("secretpass"), false);
    assert.equal(errText.includes("SELECT *"), false);
    assert.equal(errText.includes("/var/app"), false);

    const appErrRes = await fetch(`http://127.0.0.1:${port}/api/test-app-error`);
    const appErrBody = (await appErrRes.json()) as {
      success: boolean;
      error: { code: string; message: string };
      requestId: string;
    };
    assert.equal(appErrRes.status, 422);
    assert.equal(appErrBody.error.code, "UNPROCESSABLE");
    assert.equal(appErrBody.error.message, "Invalid input");
    assert.ok(appErrBody.requestId);
  } finally {
    server.close();
  }
});
