import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { AuditLogFn } from "../audit/auditService.js";
import type { DbInstance } from "../db/index.js";
import { activities, followUps } from "../db/schema/crm.js";
import { sendConfirmationEmails } from "../services/mailer.js";
import type { FollowUpDueJobData, NotificationJobData } from "./queues.js";

export interface NotificationProcessorDeps {
  logger: Pick<Logger, "info" | "warn" | "error">;
  auditLog?: AuditLogFn;
  sendEmails?: typeof sendConfirmationEmails;
}

export async function processNotificationJob(
  data: NotificationJobData,
  deps: NotificationProcessorDeps
): Promise<{ status: string; channel?: string }> {
  if (data.type === "LOG_NOTIFICATION") {
    deps.logger.info(
      {
        channel: data.channel,
        recipient: data.recipient ?? null,
        subject: data.subject,
        metadata: data.metadata ?? null,
      },
      "Background notification processed"
    );

    if (deps.auditLog) {
      await deps.auditLog({
        actor: { type: "system", id: "worker-notifications" },
        action: "NOTIFICATION_LOGGED",
        target: { type: "notification", id: data.recipient ?? data.channel },
        after: { channel: data.channel, subject: data.subject },
      });
    }

    return { status: "logged", channel: data.channel };
  }

  const emailFn = deps.sendEmails ?? sendConfirmationEmails;
  const result = await emailFn({
    name: data.name,
    email: data.email ?? null,
    phone: data.phone,
    company: data.company ?? null,
    service: data.service ?? "Consultation",
    dateLabel: data.dateLabel ?? null,
    timeSlot: data.timeSlot ?? null,
    message: data.message ?? null,
  });

  deps.logger.info(
    { leadId: data.leadId, contactRequestId: data.contactRequestId, emailSent: result.sent },
    "Processed LEAD_SUBMITTED_EMAIL job"
  );

  return { status: result.sent ? "emailed" : "skipped_smtp", channel: "email" };
}

export interface FollowUpProcessorDeps {
  db: DbInstance;
  logger: Pick<Logger, "info" | "warn" | "error">;
  auditLog: AuditLogFn;
  now?: () => Date;
}

export async function processFollowUpDueJob(
  data: FollowUpDueJobData,
  deps: FollowUpProcessorDeps
): Promise<{ processed: boolean; skippedReason?: string }> {
  const [row] = await deps.db
    .select()
    .from(followUps)
    .where(eq(followUps.id, data.followUpId))
    .limit(1);

  if (!row) {
    return { processed: false, skippedReason: "not_found" };
  }

  if (row.status !== "PENDING") {
    deps.logger.info(
      { followUpId: row.id, status: row.status },
      "Skipping FOLLOW_UP_DUE because task is no longer PENDING"
    );
    return { processed: false, skippedReason: `status_${row.status}` };
  }

  const nowIso = (deps.now ? deps.now() : new Date()).toISOString();
  const nextStatus = Date.parse(row.dueAt) < Date.parse(nowIso) ? "OVERDUE" : "PENDING";

  await deps.db
    .update(followUps)
    .set({
      remindedAt: nowIso,
      status: nextStatus,
      updatedAt: nowIso,
    })
    .where(eq(followUps.id, row.id));

  if (row.leadId) {
    await deps.db.insert(activities).values({
      leadId: row.leadId,
      type: "SYSTEM",
      summary: `Follow-up reminder triggered: ${row.title}`,
      details: `Scheduled due_at: ${row.dueAt}`,
      actorId: null,
    });
  }

  await deps.auditLog({
    actor: { type: "system", id: "worker-followups" },
    action: "FOLLOWUP_REMINDER_TRIGGERED",
    target: { type: "follow_up", id: row.id },
    after: { status: nextStatus, reminded_at: nowIso },
  });

  deps.logger.info({ followUpId: row.id, status: nextStatus }, "Processed FOLLOW_UP_DUE job");
  return { processed: true };
}
