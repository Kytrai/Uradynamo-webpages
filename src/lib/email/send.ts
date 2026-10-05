import "server-only";
import { env } from "@/lib/env";

export type EmailMessage = {
  to: string[];
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  attachments?: { filename: string; content: string; contentType?: string }[];
};

export type SendResult = { ok: true; id?: string } | { ok: false; error: string };

/** Sends email through the Resend HTTP API (no SDK needed). */
export async function sendEmail(message: EmailMessage): Promise<SendResult> {
  if (message.to.length === 0) return { ok: false, error: "no_recipient" };

  if (env.emailTransport === "log") {
    // Development/test transport: never log message bodies (personal data).
    console.info(`[email:log] to=${message.to.length} recipient(s) subject="${message.subject}"`);
    return { ok: true };
  }

  if (!env.resendApiKey) {
    console.error("[email] RESEND_API_KEY is not configured; email not sent.");
    return { ok: false, error: "not_configured" };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.resendApiKey}`,
        "Content-Type": "application/json",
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
      const body = await response.text().catch(() => "");
      console.error(`[email] Resend responded ${response.status}: ${body.slice(0, 300)}`);
      return { ok: false, error: `resend_${response.status}` };
    }
    const data = (await response.json().catch(() => ({}))) as { id?: string };
    return { ok: true, id: data.id };
  } catch (error) {
    console.error("[email] Resend request failed:", (error as Error).message);
    return { ok: false, error: "network" };
  }
}
