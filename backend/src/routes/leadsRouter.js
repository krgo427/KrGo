import express from "express";
import { normalizeLeadPayload } from "../services/leadContract.js";
import { sendConfirmationEmails } from "../services/mailer.js";

/**
 * Legacy /api/leads router preserved during KrGo 2.0 cutover.
 * Receives the shared PostgreSQL query executor so no duplicate pool is initialized.
 */
export function createLeadsRouter(options = {}) {
  const router = express.Router();
  const queryDb = typeof options.query === "function" ? options.query : null;

  router.post("/api/leads", async (req, res) => {
    const parsed = normalizeLeadPayload(req.body);
    if (!parsed.ok) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: parsed.errors,
      });
    }

    const lead = parsed.data;
    let dbSaved = false;
    let sheetSaved = false;

    if (queryDb) {
      try {
        await queryDb(
          `INSERT INTO leads (name, phone, website_type, time_slot, date_label, timestamp)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [lead.name, lead.phone, lead.service, lead.timeSlot, lead.dateLabel, lead.timestamp]
        );
        dbSaved = true;
      } catch (dbError) {
        req.log?.error({ requestId: req.requestId, err: dbError }, "Failed to save lead to database");
      }
    }

    const sheetWebhookUrl = process.env.GOOGLE_SHEETS_WEBHOOK_URL;
    if (sheetWebhookUrl) {
      try {
        const response = await fetch(sheetWebhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            Name: lead.name,
            Phone: lead.phone,
            Email: lead.email || "",
            WebsiteType: lead.service,
            TimeSlot: lead.timeSlot || "",
            DateLabel: lead.dateLabel || "",
            Message: lead.message || "",
            Timestamp: lead.timestamp,
          }),
        });
        sheetSaved = response.ok;
        if (!response.ok) {
          req.log?.warn(
            { requestId: req.requestId, status: response.status },
            "Failed to forward lead to Google Sheets"
          );
        }
      } catch (sheetError) {
        req.log?.error(
          { requestId: req.requestId, err: sheetError },
          "Error forwarding lead to Google Sheets"
        );
      }
    }

    if (!dbSaved && !sheetSaved) {
      return res.status(500).json({
        success: false,
        message: "Failed to persist lead",
      });
    }

    await sendConfirmationEmails(lead);

    return res.status(200).json({
      success: true,
      message: "Lead saved successfully",
    });
  });

  return router;
}
