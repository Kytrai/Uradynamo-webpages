/**
 * Minimal Resend API stand-in for tests.
 *   POST /emails            records a message (honours Idempotency-Key like Resend)
 *   GET  /__mock/emails     messages received (deduplicated by key)
 *   POST /__mock/mode       {"fail": true, "status": 500} to simulate an outage
 *   POST /__mock/reset
 * Run standalone: node tests/mocks/resend-mock.mjs 54999
 */
import http from "node:http";

export function startResendMock(port) {
  let mode = { fail: false, status: 500 };
  let messages = [];
  const byKey = new Map();
  let requests = 0;

  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString("utf8");
    const send = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (req.url === "/emails" && req.method === "POST") {
      requests++;
      if (req.headers.authorization !== "Bearer re_test_key") return send(401, { message: "invalid key" });
      if (mode.fail) return send(mode.status, { message: "simulated outage" });
      const key = req.headers["idempotency-key"];
      if (key && byKey.has(key)) return send(200, { id: byKey.get(key) });
      const id = `email_${messages.length + 1}`;
      const body = JSON.parse(raw);
      messages.push({ id, key, to: body.to, subject: body.subject, hasAttachment: !!body.attachments?.length, replyTo: body.reply_to });
      if (key) byKey.set(key, id);
      return send(200, { id });
    }
    if (req.url === "/__mock/emails") return send(200, { messages, requests });
    if (req.url === "/__mock/mode" && req.method === "POST") {
      mode = { fail: false, status: 500, ...JSON.parse(raw || "{}") };
      return send(200, mode);
    }
    if (req.url === "/__mock/reset" && req.method === "POST") {
      messages = [];
      byKey.clear();
      requests = 0;
      mode = { fail: false, status: 500 };
      return send(200, {});
    }
    send(404, {});
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.argv[2] ?? 54999);
  await startResendMock(port);
  console.log(`resend mock on ${port}`);
}
