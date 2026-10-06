/**
 * Structured, single-line JSON logs for the deployment platform's log viewer
 * or log drains.
 * Never pass personal data (names, emails, phone numbers, message bodies):
 * log ids, codes and counts only.
 */
type Level = "info" | "warn" | "error";

export function logEvent(level: Level, event: string, data: Record<string, unknown> = {}) {
  const line = JSON.stringify({ level, event, ts: new Date().toISOString(), ...data });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}

/** Error summary safe for logs: class, Postgres code and message (no stack). */
export function errorInfo(error: unknown): Record<string, unknown> {
  const e = error as { name?: string; code?: string; message?: string };
  return { errorName: e?.name, errorCode: e?.code, errorMessage: e?.message?.slice(0, 200) };
}
