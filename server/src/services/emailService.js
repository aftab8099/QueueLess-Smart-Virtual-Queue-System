const nodemailer = require("nodemailer");

/**
 * Optional email notifications (Phase 8).
 *
 * Disabled by default (EMAIL_ENABLED=false). When enabled, SMTP
 * settings come only from environment variables — never hardcoded.
 * EMAIL_TRANSPORT=json uses nodemailer's jsonTransport (dev/test:
 * composes the message without any network/SMTP server).
 *
 * sendQueueEmail NEVER throws: queue operations must succeed even
 * if email delivery fails. It returns a result object describing
 * what happened, and logs failures server-side.
 */

function emailConfig() {
  return {
    enabled: String(process.env.EMAIL_ENABLED || "false").toLowerCase() === "true",
    transport: (process.env.EMAIL_TRANSPORT || "smtp").toLowerCase(),
    host: process.env.SMTP_HOST || "",
    port: parseInt(process.env.SMTP_PORT, 10) || 587,
    secure: String(process.env.SMTP_SECURE || "false").toLowerCase() === "true",
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
    from: process.env.EMAIL_FROM || process.env.SMTP_USER || "QueueLess <no-reply@queueless.local>",
  };
}

function createTransporter(config) {
  if (config.transport === "json") {
    return nodemailer.createTransport({ jsonTransport: true });
  }
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.user ? { user: config.user, pass: config.pass } : undefined,
    // Fail fast on a misconfigured/unreachable SMTP server instead
    // of hanging the fire-and-forget send (Phase 9).
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

const EVENT_COPY = {
  joined: {
    subject: (token) => `QueueLess: token ${token.tokenNumber} confirmed`,
    line: (token, serviceName) =>
      `You have joined the ${serviceName} queue. Your token is ${token.tokenNumber}. Please show your QR code at the counter when your token is called.`,
  },
  called: {
    subject: (token) => `QueueLess: token ${token.tokenNumber} called — please proceed`,
    line: (token, serviceName, counterName) =>
      `Your token ${token.tokenNumber} for ${serviceName} has been called${counterName ? ` at ${counterName}` : ""}. Please proceed to the counter and show your QR code.`,
  },
  completed: {
    subject: (token) => `QueueLess: token ${token.tokenNumber} completed`,
    line: (token, serviceName) =>
      `Your ${serviceName} service for token ${token.tokenNumber} is complete. Thank you for using QueueLess.`,
  },
};

/**
 * Fire-and-forget queue email. `event` is joined | called |
 * completed. Returns { sent, skipped, reason?, message? }.
 */
async function sendQueueEmail({ event, user, token, serviceName, counterName }) {
  try {
    const config = emailConfig();
    if (!config.enabled) return { sent: false, skipped: true, reason: "disabled" };
    if (!user || !user.email || !token || !EVENT_COPY[event]) {
      return { sent: false, skipped: true, reason: "missing-data" };
    }
    if (config.transport !== "json" && !config.host) {
      console.error("[QueueLess] email enabled but SMTP_HOST is not configured; skipping.");
      return { sent: false, skipped: true, reason: "smtp-not-configured" };
    }
    const copy = EVENT_COPY[event];
    const service = serviceName || "QueueLess";
    const text = [
      `Hello ${user.fullName || "there"},`,
      "",
      copy.line(token, service, counterName),
      "",
      `Token: ${token.tokenNumber} · Service: ${service} · Date: ${token.queueDate}`,
      "",
      "— QueueLess",
    ].join("\n");
    const transporter = createTransporter(config);
    const info = await transporter.sendMail({
      from: config.from,
      to: user.email,
      subject: copy.subject(token),
      text,
    });
    return {
      sent: true,
      skipped: false,
      messageId: info.messageId || null,
      // jsonTransport returns the composed message — handy for tests.
      message: typeof info.message === "string" ? info.message : undefined,
    };
  } catch (error) {
    console.error("[QueueLess] email delivery failed:", error.message);
    return { sent: false, skipped: false, reason: "delivery-failed" };
  }
}

module.exports = { sendQueueEmail, emailConfig };
