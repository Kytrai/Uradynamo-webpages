// Test-only accounts for the local admin browser tests (never production).
export const ADMIN_E2E = {
  port: 8797,
  turnstilePort: 8798,
  base: 'http://127.0.0.1:8797',
  accounts: [
    // Behaves like the shipped default account: password change forced at first sign-in.
    { id: 'e2e-desktop', email: 'oletus-desktop@example.test', password: 'E2E oletus desktop 2026', mustChange: true },
    { id: 'e2e-mobile', email: 'oletus-mobile@example.test', password: 'E2E oletus mobiili 2026', mustChange: true },
    { id: 'e2e-editor', email: 'toimittaja@example.test', password: 'E2E toimittaja salasana', mustChange: false },
  ],
};
