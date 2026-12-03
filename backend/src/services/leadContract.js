/**
 * Normalizes and validates incoming lead payloads across legacy PascalCase
 * and canonical lowercase API fields without exposing arbitrary properties.
 */

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const HTML_ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/[&<>"']/g, (char) => HTML_ESCAPE_MAP[char]);
}

export function sanitizeHeaderText(value) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/[\r\n]+/g, " ").trim();
}

function readTrimmedString(body, keys, maxLength = 255) {
  for (const key of keys) {
    const raw = body[key];
    if (typeof raw === "string") {
      const trimmed = raw.trim();
      if (trimmed.length > 0) {
        return trimmed.slice(0, maxLength);
      }
    }
  }
  return "";
}

export function normalizeLeadPayload(rawBody) {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    return { ok: false, errors: ["Request body must be a JSON object."] };
  }

  const errors = [];

  const name = readTrimmedString(rawBody, ["name", "Name"], 255);
  if (!name) {
    errors.push("Field 'name' is required.");
  }

  const phone = readTrimmedString(rawBody, ["phone", "Phone"], 50);
  const digitsOnly = phone.replace(/\D/g, "");
  if (!phone || digitsOnly.length < 7 || digitsOnly.length > 15) {
    errors.push("Field 'phone' must contain between 7 and 15 digits.");
  }

  let email = readTrimmedString(rawBody, ["email", "Email"], 255);
  if (email.toLowerCase() === "not provided") {
    email = "";
  }
  if (email && !EMAIL_REGEX.test(email)) {
    errors.push("Field 'email' must be a valid email address.");
  }

  const service = readTrimmedString(
    rawBody,
    ["service", "websiteType", "WebsiteType", "projectType", "ProjectType", "businessType"],
    255
  );
  const company = readTrimmedString(rawBody, ["company", "Company"], 255);
  const timeSlot = readTrimmedString(rawBody, ["timeSlot", "TimeSlot", "callRequestTime"], 255);
  const dateLabel = readTrimmedString(rawBody, ["dateLabel", "DateLabel", "callRequestDate"], 255);
  const message = readTrimmedString(rawBody, ["message", "Message"], 2000);
  const timestamp =
    readTrimmedString(rawBody, ["timestamp", "Timestamp"], 255) ||
    new Date().toISOString();

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    data: {
      name,
      phone,
      email: email || null,
      service: service || "General Inquiry",
      company: company || null,
      timeSlot: timeSlot || null,
      dateLabel: dateLabel || null,
      message: message || null,
      timestamp,
    },
  };
}
