// Ports and local-only settings for the public booking browser tests.
// Never production: loopback only, fresh local D1 per run.
export const BOOKING_E2E = {
  port: 8801,
  turnstilePort: 8802,
  emailPort: 8803,
  base: 'http://127.0.0.1:8801',
  ownerEmail: 'omistaja@example.test',
  // Lets a test add an availability block / read outbox status (never production).
  admin: { email: 'varaus-admin@example.test', password: 'E2E varaus ylläpito 2026' },
};
