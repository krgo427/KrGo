import { sendConfirmationEmails } from "../services/mailer.js";

export type MessagingChannel = "email" | "whatsapp";

export interface OutboundMessagePayload {
  channel: MessagingChannel;
  recipient: string;
  subject?: string;
  body: string;
  metadata?: Record<string, unknown>;
}

export interface MessageDraftResult {
  channel: MessagingChannel;
  recipient: string;
  subject?: string;
  body: string;
  draftedAt: string;
}

export interface MessageSendResult {
  sent: boolean;
  provider: string;
  messageId?: string;
  reason?: string;
}

/**
 * Provider-agnostic outbound messaging gateway (no coupled WhatsApp Web or vendor lock-in).
 */
export interface MessagingGateway {
  readonly channel: MessagingChannel;
  draftMessage(payload: OutboundMessagePayload): Promise<MessageDraftResult>;
  sendMessage(payload: OutboundMessagePayload): Promise<MessageSendResult>;
}

export interface EmailSendParams {
  to: string;
  subject: string;
  textOrHtml: string;
  leadContext?: {
    name: string;
    email?: string | null;
    phone: string;
    company?: string | null;
    service?: string | null;
    dateLabel?: string | null;
    timeSlot?: string | null;
    message?: string | null;
  };
}

export interface EmailThreadMessage {
  id: string;
  from: string;
  to: string;
  subject: string;
  snippet: string;
  timestamp: string;
}

/**
 * Email capability gateway supporting draft-first workflows cleanly alongside transactional sending.
 */
export interface EmailGateway {
  send(params: EmailSendParams): Promise<MessageSendResult>;
  draft(params: Omit<EmailSendParams, "leadContext">): Promise<MessageDraftResult>;
  reply(threadId: string, params: Omit<EmailSendParams, "leadContext">): Promise<MessageSendResult>;
  getThread(threadId: string): Promise<EmailThreadMessage[]>;
}

export function createNodemailerEmailGateway(
  sendLeadEmails = sendConfirmationEmails
): EmailGateway {
  return {
    async send(params) {
      if (params.leadContext) {
        const res = await sendLeadEmails(params.leadContext);
        return {
          sent: Boolean(res.sent),
          provider: "nodemailer",
          reason: res.reason,
        };
      }

      return {
        sent: false,
        provider: "nodemailer",
        reason: "direct_custom_email_not_enabled_use_draft_or_lead_template",
      };
    },

    async draft(params) {
      return {
        channel: "email",
        recipient: params.to,
        subject: params.subject,
        body: params.textOrHtml,
        draftedAt: new Date().toISOString(),
      };
    },

    async reply(_threadId, _params) {
      return {
        sent: false,
        provider: "nodemailer",
        reason: "thread_reply_not_configured",
      };
    },

    async getThread(_threadId) {
      return [];
    },
  };
}
