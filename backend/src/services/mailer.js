import nodemailer from "nodemailer";
import { escapeHtml, sanitizeHeaderText } from "./leadContract.js";

const createTransporter = () => {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: parseInt(process.env.SMTP_PORT, 10) || 587,
    secure: process.env.SMTP_SECURE === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
};

export function buildLeadEmailMessages(leadData, { smtpUser, companyEmail }) {
  const safeName = escapeHtml(leadData?.name || "Valued Customer");
  const safeEmail = escapeHtml(leadData?.email || "Not provided");
  const safePhone = escapeHtml(leadData?.phone || "N/A");
  const safeCompany = escapeHtml(leadData?.company || "N/A");
  const safeService = escapeHtml(leadData?.service || "General Inquiry");
  const safeTimeSlot = escapeHtml(leadData?.timeSlot || "");
  const safeDateLabel = escapeHtml(leadData?.dateLabel || "");
  const safeMessage = escapeHtml(leadData?.message || "No message provided.");

  const subjectName = sanitizeHeaderText(leadData?.name || "Visitor");
  const subjectService = sanitizeHeaderText(leadData?.service || "General Inquiry");

  const scheduleLine =
    safeDateLabel || safeTimeSlot
      ? `<li><strong>Preferred Call:</strong> ${[safeDateLabel, safeTimeSlot].filter(Boolean).join(" at ")}</li>`
      : "";

  const userMailOptions = leadData?.email
    ? {
        from: `"KrGo Technology Solutions" <${smtpUser}>`,
        to: leadData.email,
        subject: "We received your inquiry - KrGo Technology Solutions",
        html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <h2 style="color: #2563eb;">Thank you for contacting us, ${safeName}!</h2>
        <p>We have successfully received your inquiry regarding <strong>${safeService}</strong>.</p>
        <p>Our team will review your requirements and get back to you within 24 business hours.</p>
        
        <h3 style="margin-top: 30px;">Your submission details:</h3>
        <ul style="background: #f8fafc; padding: 15px 30px; border-radius: 5px;">
          <li><strong>Name:</strong> ${safeName}</li>
          <li><strong>Email:</strong> ${safeEmail}</li>
          <li><strong>Phone:</strong> ${safePhone}</li>
          ${leadData?.company ? `<li><strong>Company:</strong> ${safeCompany}</li>` : ""}
          <li><strong>Service:</strong> ${safeService}</li>
          ${scheduleLine}
        </ul>
        
        <p style="margin-top: 30px; color: #64748b;">
          Best regards,<br/>
          <strong>KrGo Technology Solutions Team</strong><br/>
          <a href="https://krgotech.com">krgotech.com</a>
        </p>
      </div>
    `,
      }
    : null;

  const companyMailOptions = {
    from: `"KrGo Website" <${smtpUser}>`,
    to: companyEmail,
    subject: `New Lead: ${subjectService} from ${subjectName}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <h2 style="color: #2563eb;">New Lead Received</h2>
        <p>A new inquiry has been received via KrGo.</p>
        
        <h3>Lead Details:</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Name:</strong></td>
            <td style="padding: 8px; border-bottom: 1px solid #eee;">${safeName}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Email:</strong></td>
            <td style="padding: 8px; border-bottom: 1px solid #eee;">${safeEmail}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Phone:</strong></td>
            <td style="padding: 8px; border-bottom: 1px solid #eee;">${safePhone}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Company:</strong></td>
            <td style="padding: 8px; border-bottom: 1px solid #eee;">${safeCompany}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Service:</strong></td>
            <td style="padding: 8px; border-bottom: 1px solid #eee;">${safeService}</td>
          </tr>
          ${
            safeDateLabel || safeTimeSlot
              ? `<tr>
            <td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Preferred Call:</strong></td>
            <td style="padding: 8px; border-bottom: 1px solid #eee;">${[safeDateLabel, safeTimeSlot].filter(Boolean).join(" at ")}</td>
          </tr>`
              : ""
          }
        </table>
        
        <h3>Message:</h3>
        <div style="background: #f8fafc; padding: 15px; border-radius: 5px; white-space: pre-wrap;">${safeMessage}</div>
      </div>
    `,
  };

  return { userMailOptions, companyMailOptions };
}

export const sendConfirmationEmails = async (leadData, options = {}) => {
  const smtpUser = options.smtpUser ?? process.env.SMTP_USER;
  const smtpPass = options.smtpPass ?? process.env.SMTP_PASS;
  const companyEmail = options.companyEmail ?? (process.env.COMPANY_EMAIL || smtpUser);

  if (!smtpUser || !smtpPass) {
    console.warn("SMTP credentials not configured. Skipping email sending.");
    return { sent: false, reason: "smtp_not_configured" };
  }

  const transporter = options.transporter || createTransporter();
  const { userMailOptions, companyMailOptions } = buildLeadEmailMessages(leadData, {
    smtpUser,
    companyEmail,
  });

  const tasks = [transporter.sendMail(companyMailOptions)];
  if (userMailOptions) {
    tasks.push(transporter.sendMail(userMailOptions));
  }

  try {
    await Promise.all(tasks);
    console.log("Lead notification email(s) sent successfully");
    return { sent: true, clientEmailSent: Boolean(userMailOptions) };
  } catch (error) {
    console.error("Error sending confirmation emails:", error.message);
    return { sent: false, reason: "send_failed" };
  }
};
