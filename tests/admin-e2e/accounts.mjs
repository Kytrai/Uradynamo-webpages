// Test-only accounts for the local admin browser tests (never production).
// Authenticated session persisted once per run (gitignored) and reused by
// specs via test.use({ storageState }) — never committed, never production.
export const ADMIN_AUTH_STATE = "test-results/admin-e2e/.auth/admin.json";
export const ADMIN_E2E = {
  port: 8797,
  turnstilePort: 8798,
  base: 'http://127.0.0.1:8797',
  accounts: [
    // Behaves like the shipped default account: password change forced at first sign-in.
    { id: 'e2e-desktop', email: 'oletus-desktop@example.test', password: 'E2E oletus desktop 2026', mustChange: true },
    { id: 'e2e-mobile', email: 'oletus-mobile@example.test', password: 'E2E oletus mobiili 2026', mustChange: true },
    { id: 'e2e-editor', email: 'toimittaja@example.test', password: 'E2E toimittaja salasana', mustChange: false },
    // Shared storageState session (auth.setup.ts). Dedicated: no spec changes
    // its email/password, which would sign out every other session of it.
    { id: 'e2e-session', email: 'istunto@example.test', password: 'E2E jaettu istunto 2026', mustChange: false },
  ],
};
