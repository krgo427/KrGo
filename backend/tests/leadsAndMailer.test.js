import test from "node:test";
import assert from "node:assert/strict";
import { escapeHtml, normalizeLeadPayload } from "../src/services/leadContract.js";
import { buildLeadEmailMessages, sendConfirmationEmails } from "../src/services/mailer.js";
import { createApp, getAllowedOrigins } from "../src/app.ts";
import { parseEnv } from "../src/config/env.ts";

test("normalizeLeadPayload accepts canonical lowercase fields and strips unknown keys", () => {
  const result = normalizeLeadPayload({
    name: "  Aarav Patel ",
    phone: "9876543210",
    email: "aarav@example.com",
    service: "Custom CRM",
    company: "Patel Traders",
    message: "Need billing + CRM",
    adminOverride: true,
  });

  assert.equal(result.ok, true);
  assert.equal(result.data.name, "Aarav Patel");
  assert.equal(result.data.phone, "9876543210");
  assert.equal(result.data.email, "aarav@example.com");
  assert.equal(result.data.service, "Custom CRM");
  assert.equal("adminOverride" in result.data, false);
});

test("normalizeLeadPayload supports legacy PascalCase keys and normalizes 'Not Provided' email", () => {
  const result = normalizeLeadPayload({
    Name: "Riya",
    Phone: "+91 98765 43210",
    Email: "Not Provided",
    WebsiteType: "E-commerce Store",
    TimeSlot: "10:00 AM",
    DateLabel: "Mon, Apr 8",
    Timestamp: "2026-04-08T10:00:00Z",
  });

  assert.equal(result.ok, true);
  assert.equal(result.data.name, "Riya");
  assert.equal(result.data.email, null);
  assert.equal(result.data.service, "E-commerce Store");
  assert.equal(result.data.timeSlot, "10:00 AM");
  assert.equal(result.data.dateLabel, "Mon, Apr 8");
});

test("normalizeLeadPayload rejects missing name, invalid phone, and invalid email", () => {
  const result = normalizeLeadPayload({
    name: "   ",
    phone: "123",
    email: "not-an-email",
  });

  assert.equal(result.ok, false);
  assert.equal(result.errors.length, 3);
});

test("escapeHtml escapes dangerous HTML characters and never outputs undefined", () => {
  assert.equal(escapeHtml(undefined), "");
  assert.equal(escapeHtml(null), "");
  assert.equal(
    escapeHtml(`<script>alert("xss")</script> & 'test'`),
    "&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;"
  );
});

test("buildLeadEmailMessages escapes HTML, avoids undefined, and omits user email when missing", () => {
  const { userMailOptions, companyMailOptions } = buildLeadEmailMessages(
    {
      name: "<b>Mallory</b>",
      phone: "9876543210",
      email: null,
      service: "Website\r\nBcc: evil@attacker.com",
      message: "<img src=x onerror=alert(1)>",
    },
    { smtpUser: "noreply@krgo.test", companyEmail: "team@krgo.test" }
  );

  assert.equal(userMailOptions, null);
  assert.equal(companyMailOptions.to, "team@krgo.test");
  assert.equal(companyMailOptions.subject.includes("\r"), false);
  assert.equal(companyMailOptions.subject.includes("\n"), false);
  assert.equal(companyMailOptions.html.includes("undefined"), false);
  assert.equal(companyMailOptions.html.includes("&lt;b&gt;Mallory&lt;/b&gt;"), true);
  assert.equal(companyMailOptions.html.includes("&lt;img src=x onerror=alert(1)&gt;"), true);
});

test("sendConfirmationEmails sends 1 email without client email and 2 emails with client email", async () => {
  const sent = [];
  const fakeTransporter = {
    async sendMail(mailOptions) {
      sent.push(mailOptions);
    },
  };

  const withoutEmail = await sendConfirmationEmails(
    { name: "Lead One", phone: "9876543210", email: null, service: "ERP" },
    {
      smtpUser: "noreply@krgo.test",
      smtpPass: "secret",
      companyEmail: "team@krgo.test",
      transporter: fakeTransporter,
    }
  );
  assert.deepEqual(withoutEmail, { sent: true, clientEmailSent: false });
  assert.equal(sent.length, 1);

  sent.length = 0;
  const withEmail = await sendConfirmationEmails(
    { name: "Lead Two", phone: "9876543210", email: "lead@example.com", service: "CRM" },
    {
      smtpUser: "noreply@krgo.test",
      smtpPass: "secret",
      companyEmail: "team@krgo.test",
      transporter: fakeTransporter,
    }
  );
  assert.deepEqual(withEmail, { sent: true, clientEmailSent: true });
  assert.equal(sent.length, 2);
});

test("getAllowedOrigins parses CORS_ORIGIN and enforces strict production behavior", () => {
  assert.deepEqual(getAllowedOrigins({ NODE_ENV: "development" }), [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
  ]);
  assert.deepEqual(getAllowedOrigins({ NODE_ENV: "production" }), []);
  assert.deepEqual(
    getAllowedOrigins({
      NODE_ENV: "production",
      CORS_ORIGIN: "https://krgo.example.com, https://admin.krgo.example.com ",
    }),
    ["https://krgo.example.com", "https://admin.krgo.example.com"]
  );
});

test("Express app rejects disallowed CORS origin and invalid POST /api/leads payloads", async () => {
  const prevOrigin = process.env.CORS_ORIGIN;
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  process.env.CORS_ORIGIN = "https://allowed.krgo.test";

  const env = parseEnv({
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://user:pass@localhost:5432/krgo",
    CORS_ORIGIN: "https://allowed.krgo.test",
    BETTER_AUTH_SECRET: "leads-test-secret-minimum-32-characters!",
    BETTER_AUTH_URL: "https://api.krgo.test",
  });
  const app = createApp({ env, checkReadiness: async () => ({ ok: true }) });
  const server = app.listen(0);
  try {
    const port = server.address().port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);

    const corsDeniedRes = await fetch(`${baseUrl}/health`, {
      headers: { Origin: "https://evil.example.com" },
    });
    assert.equal(corsDeniedRes.status, 403);

    const badLeadRes = await fetch(`${baseUrl}/api/leads`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://allowed.krgo.test",
      },
      body: JSON.stringify({ name: "", phone: "12" }),
    });
    assert.equal(badLeadRes.status, 400);
    const badLeadBody = await badLeadRes.json();
    assert.equal(badLeadBody.success, false);
    assert.equal(Array.isArray(badLeadBody.errors), true);
  } finally {
    server.close();
    if (prevOrigin === undefined) delete process.env.CORS_ORIGIN;
    else process.env.CORS_ORIGIN = prevOrigin;
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
  }
});
