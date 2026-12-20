import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../src/app.js";
import { createAuth } from "../src/auth/auth.js";
import { parseEnv } from "../src/config/env.js";
import type { DbInstance } from "../src/db/index.js";
import { bootstrapInitialOwner } from "../src/scripts/bootstrapOwner.js";

function extractCookieHeader(setCookieHeaders: string[]): string {
  return setCookieHeaders
    .map((header) => header.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

async function createSeededAuthApp() {
  const memoryData = { user: [], session: [], account: [], verification: [] };
  const env = parseEnv({
    NODE_ENV: "test",
    BETTER_AUTH_SECRET: "test-secret-key-minimum-32-characters-long",
    BETTER_AUTH_URL: "http://localhost:5000",
    CORS_ORIGIN: "http://localhost:5173",
  });

  // Temporarily allow signUp on a helper instance to seed an admin user via Better Auth's password hasher
  const seederAuth = createAuth({
    env,
    memoryData,
    disableSignUp: false,
  });

  await seederAuth.api.signUpEmail({
    body: {
      name: "KrGo Admin",
      email: "admin@krgo.test",
      password: "StrongPassword123!",
    },
  });

  // Production-mode runtime auth disables public self-signup
  const auth = createAuth({
    env,
    memoryData,
    disableSignUp: true,
  });

  const app = createApp({
    env,
    auth,
    checkReadiness: async () => ({ ok: true }),
  });

  return { app, env };
}

test("Better Auth blocks unauthenticated session requests and public self-signup", async () => {
  const { app } = await createSeededAuthApp();
  const server = app.listen(0);

  try {
    const port = (server.address() as { port: number }).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    // Unauthenticated protected request -> 401
    const unauthRes = await fetch(`${baseUrl}/api/v1/auth/session`);
    const unauthBody = (await unauthRes.json()) as {
      success: boolean;
      error: { code: string; message: string };
      requestId: string;
    };
    assert.equal(unauthRes.status, 401);
    assert.equal(unauthBody.success, false);
    assert.equal(unauthBody.error.code, "UNAUTHORIZED");
    assert.ok(unauthBody.requestId);

    const unauthMeRes = await fetch(`${baseUrl}/api/v1/auth/me`);
    assert.equal(unauthMeRes.status, 401);

    // Better Auth native /api/auth/get-session must resolve cleanly (never 404)
    const getSessionUnauthRes = await fetch(`${baseUrl}/api/auth/get-session`);
    assert.equal(getSessionUnauthRes.status, 200);
    assert.equal(await getSessionUnauthRes.json(), null);

    // Public sign-up must remain disabled
    const signUpRes = await fetch(`${baseUrl}/api/auth/sign-up/email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:5173",
      },
      body: JSON.stringify({
        name: "Intruder",
        email: "intruder@example.com",
        password: "Password123!",
      }),
    });
    assert.ok(signUpRes.status >= 400);

    // /health and /ready still work without authentication
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);

    const readyRes = await fetch(`${baseUrl}/ready`);
    assert.equal(readyRes.status, 200);
  } finally {
    server.close();
  }
});

test("Better Auth login, session persistence, invalid credentials rejection, and logout invalidation", async () => {
  const { app } = await createSeededAuthApp();
  const server = app.listen(0);

  try {
    const port = (server.address() as { port: number }).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    // 1. Invalid credentials -> rejected
    const badLoginRes = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:5173",
      },
      body: JSON.stringify({
        email: "admin@krgo.test",
        password: "WrongPassword999!",
      }),
    });
    assert.equal(badLoginRes.ok, false);
    assert.equal(badLoginRes.headers.getSetCookie().length, 0);

    // 2. Valid login -> session cookie established (HttpOnly)
    const loginRes = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:5173",
      },
      body: JSON.stringify({
        email: "admin@krgo.test",
        password: "StrongPassword123!",
      }),
    });
    assert.equal(loginRes.status, 200);
    const setCookies = loginRes.headers.getSetCookie();
    assert.ok(setCookies.length > 0);
    assert.ok(setCookies.some((c) => c.toLowerCase().includes("httponly")));

    const cookieHeader = extractCookieHeader(setCookies);
    assert.ok(cookieHeader.length > 0);

    // 3. Authenticated protected API request -> accepted (twice to prove session persistence)
    for (let attempt = 0; attempt < 2; attempt++) {
      const sessionRes = await fetch(`${baseUrl}/api/v1/auth/session`, {
        headers: { Cookie: cookieHeader },
      });
      const sessionBody = (await sessionRes.json()) as {
        success: boolean;
        data: { user: { email: string; name: string }; session: { id: string } };
      };
      assert.equal(sessionRes.status, 200);
      assert.equal(sessionBody.success, true);
      assert.equal(sessionBody.data.user.email, "admin@krgo.test");
      assert.equal(sessionBody.data.user.name, "KrGo Admin");
      assert.ok(sessionBody.data.session.id);

      const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
        headers: { Cookie: cookieHeader },
      });
      const meBody = (await meRes.json()) as {
        authenticated: boolean;
        user: Record<string, unknown>;
      };
      assert.equal(meRes.status, 200);
      assert.equal(meBody.authenticated, true);
      assert.equal(meBody.user.email, "admin@krgo.test");
      assert.equal(meBody.user.role, "viewer");
      assert.equal("password" in meBody.user, false);
      assert.equal("passwordHash" in meBody.user, false);
      assert.equal("token" in meBody.user, false);

      const getSessionAuthRes = await fetch(`${baseUrl}/api/auth/get-session`, {
        headers: { Cookie: cookieHeader },
      });
      const getSessionAuthBody = (await getSessionAuthRes.json()) as {
        user?: { email: string };
        session?: { id: string };
      } | null;
      assert.equal(getSessionAuthRes.status, 200);
      assert.equal(getSessionAuthBody?.user?.email, "admin@krgo.test");
      assert.ok(getSessionAuthBody?.session?.id);
    }

    // 4. Logout -> session invalidated
    const logoutRes = await fetch(`${baseUrl}/api/auth/sign-out`, {
      method: "POST",
      headers: {
        Cookie: cookieHeader,
        Origin: "http://localhost:5173",
      },
    });
    assert.equal(logoutRes.status, 200);

    // 5. Reusing invalidated cookie -> rejected with 401
    const afterLogoutRes = await fetch(`${baseUrl}/api/v1/auth/session`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(afterLogoutRes.status, 401);
  } finally {
    server.close();
  }
});

test("bootstrapInitialOwner rejects missing or weak bootstrap credentials without mutating database", async () => {
  const env = parseEnv({ NODE_ENV: "test" });
  let dbTouched = false;
  const untouchedDb = new Proxy(
    {},
    {
      get() {
        dbTouched = true;
        throw new Error("DB should not be touched when bootstrap env vars are invalid");
      },
    }
  ) as DbInstance;

  await assert.rejects(
    () =>
      bootstrapInitialOwner({
        env,
        db: untouchedDb,
        rawBootstrapEnv: {},
      }),
    /Invalid bootstrap owner configuration/
  );

  await assert.rejects(
    () =>
      bootstrapInitialOwner({
        env,
        db: untouchedDb,
        rawBootstrapEnv: {
          BOOTSTRAP_OWNER_EMAIL: "owner@krgo.in",
          BOOTSTRAP_OWNER_PASSWORD: "short",
        },
      }),
    /at least 8 characters/
  );

  assert.equal(dbTouched, false);

  // Refuses duplicate owner creation when an owner already exists
  const existingOwnerDb = {
    select() {
      return {
        from() {
          return {
            where() {
              return {
                limit: async () => [{ id: "existing-owner-id" }],
              };
            },
          };
        },
      };
    },
  } as unknown as DbInstance;

  const duplicateRes = await bootstrapInitialOwner({
    env,
    db: existingOwnerDb,
    rawBootstrapEnv: {
      BOOTSTRAP_OWNER_EMAIL: "second@krgo.in",
      BOOTSTRAP_OWNER_PASSWORD: "StrongPassword123!",
      BOOTSTRAP_OWNER_NAME: "Second Owner",
    },
  });
  assert.deepEqual(duplicateRes, {
    created: false,
    reason: "owner_already_exists",
    userId: "existing-owner-id",
  });
});
