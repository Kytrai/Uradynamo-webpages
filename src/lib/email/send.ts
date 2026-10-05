import "server-only";
import { env } from "@/lib/env";

export type EmailMessage = {
  to: string[];
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  attachments?: { filename: string; content: string; contentType?: string }[];
  /** Resend idempotency key: retries with the same key never send twice. */
  idempotencyKey?: string;
};

export type SendResult = { ok: true; id?: string } | { ok: false; error: string };

/** Sends email through the Resend HTTP API (no SDK needed). */
export async function sendEmail(message: EmailMessage): Promise<SendResult> {
  if (message.to.length === 0) return { ok: false, error: "no_recipient" };

  if (env.emailTransport === "log") {
    // Development/test transport: never log message bodies (personal data).
    console.info(JSON.stringify({ level: "info", event: "email.log_transport", recipients: message.to.length }));
    return { ok: true };
  }

  if (!env.resendApiKey) {
    return { ok: false, error: "resend_not_configured" };
  }

  try {
    const response = await fetch(`${env.resendApiUrl}/emails`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.resendApiKey}`,
        "Content-Type": "application/json",
        ...(message.idempotencyKey ? { "Idempotency-Key": message.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: env.emailFrom,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
        reply_to: message.replyTo,
        attachments: message.attachments?.map((a) => ({
          filename: a.filename,
          content: Buffer.from(a.content, "utf8").toString("base64"),
          content_type: a.contentType,
        })),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      return { ok: false, error: `resend_http_${response.status}` };
    }
    const data = (await response.json().catch(() => ({}))) as { id?: string };
    return { ok: true, id: data.id };
  } catch (error) {
    return { ok: false, error: (error as Error).name === "TimeoutError" ? "resend_timeout" : "resend_network" };
  }
}
