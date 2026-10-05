import { env } from "@/lib/env";
import { sendEmail } from "@/lib/email/send";
import { contactNotificationEmail } from "@/lib/email/templates";
import { isSameOrigin, json, readJson } from "@/lib/http";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { antiSpamSchema, contactSchema, fieldErrors, isLikelyBot } from "@/lib/validation";

/** POST /api/contact → forwards the message to UraDynamo by email. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403);

  const body = await readJson(request);
  if (!body || typeof body !== "object") return json({ error: "invalid_request" }, 400);

  const spam = antiSpamSchema.safeParse(body);
  // Bots get a normal-looking success so they do not learn to adapt.
  if (!spam.success || isLikelyBot(spam.data)) return json({ ok: true });

  const parsed = contactSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: "validation", fields: fieldErrors(parsed.error) }, 422);
  }

  if (!(await rateLimit("contact", clientIp(request.headers)))) {
    return json({ error: "rate_limited" }, 429);
  }

  if (env.emailNotifyTo.length === 0 && env.emailTransport === "resend") {
    console.error("[contact] EMAIL_NOTIFY_TO is not configured.");
    return json({ error: "unavailable" }, 503);
  }

  const email = contactNotificationEmail(parsed.data);
  const result = await sendEmail({
    to: env.emailNotifyTo.length ? env.emailNotifyTo : ["dev@localhost"],
    subject: email.subject,
    text: email.text,
    html: email.html,
    replyTo: parsed.data.email,
  });
  if (!result.ok) return json({ error: "send_failed" }, 502);
  return json({ ok: true });
}
