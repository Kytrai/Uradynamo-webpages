import { describe, expect, it } from 'vitest';
import { PASSWORD_ITERATIONS, hashPassword, passwordProblem, verifyPassword } from '@/lib/cloudflare/password';
import { turnstileVerifyUrl } from '@/lib/cloudflare/security';
import type { CloudflareEnv } from '@/lib/cloudflare/types';

describe('admin password hashing', () => {
  it('hashes with PBKDF2-SHA256, a random salt and the Workers maximum iterations', async () => {
    const a = await hashPassword('Kesäpäivä ja kolme kissaa'), b = await hashPassword('Kesäpäivä ja kolme kissaa');
    expect(a).toMatch(new RegExp(`^pbkdf2-sha256\\$${PASSWORD_ITERATIONS}\\$[A-Za-z0-9+/=]{24}\\$[A-Za-z0-9+/=]{44}$`));
    expect(a).not.toBe(b); // different salts
    expect(await verifyPassword('Kesäpäivä ja kolme kissaa', a)).toBe(true);
    expect(await verifyPassword('kesäpäivä ja kolme kissaa', a)).toBe(false);
    expect(await verifyPassword('', a)).toBe(false);
  });
  it('treats equivalent Unicode forms of the same password alike', async () => {
    const hash = await hashPassword('Kesäpäivä ja kolme kissaa');
    expect(await verifyPassword('Kesäpäivä ja kolme kissaa'.normalize('NFD'), hash)).toBe(true);
  });
  it('rejects malformed or weakened stored hashes instead of throwing', async () => {
    const hash = await hashPassword('Kesäpäivä ja kolme kissaa');
    const [, , salt, digest] = hash.split('$');
    for (const stored of ['', 'plain-text', `md5$1$${salt}$${digest}`, `pbkdf2-sha256$1$${salt}$${digest}`,
      `pbkdf2-sha256$999999999$${salt}$${digest}`, `pbkdf2-sha256$100000$***$${digest}`, `pbkdf2-sha256$100000$${salt}$`]) {
      expect(await verifyPassword('Kesäpäivä ja kolme kissaa', stored)).toBe(false);
    }
  });
});

describe('admin password rules', () => {
  it.each([
    ['lyhyt', 'password_too_short'],
    ['x'.repeat(129), 'password_too_long'],
    ['Salasana1234', 'password_too_common'],
    ['aaaaaaaaaaaaaa', 'password_too_common'],
    ['abababababababab', 'password_too_common'],
    ['johanna-uusi-salasana', 'password_contains_email'],
  ])('%s → %s', (password, problem) => {
    expect(passwordProblem(password, 'johanna@example.com')).toBe(problem);
  });
  it('accepts a long passphrase', () => {
    expect(passwordProblem('Talvi-ilta, kaksi koiraa ja kuu', 'johanna@example.com')).toBeNull();
    expect(passwordProblem('ÄäkkösetKelpaavat2026', 'jo@example.com')).toBeNull();
  });
});

describe('Turnstile verification endpoint', () => {
  const env = (APP_BASE_URL: string, TURNSTILE_VERIFY_URL?: string) => ({ APP_BASE_URL, TURNSTILE_VERIFY_URL }) as CloudflareEnv;
  const official = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
  it('always uses Cloudflare in production, whatever the variables say', () => {
    expect(turnstileVerifyUrl(env('https://uradynamo.fi'))).toBe(official);
    expect(turnstileVerifyUrl(env('https://uradynamo.fi', 'http://127.0.0.1:9999/verify'))).toBe(official);
    expect(turnstileVerifyUrl(env('https://uradynamo.fi', 'https://evil.example/verify'))).toBe(official);
  });
  it('allows a local mock only for a locally running site', () => {
    expect(turnstileVerifyUrl(env('http://127.0.0.1:8787', 'http://127.0.0.1:9999/verify'))).toBe('http://127.0.0.1:9999/verify');
    expect(turnstileVerifyUrl(env('http://localhost:8787', 'https://evil.example/verify'))).toBe(official);
    expect(turnstileVerifyUrl(env('http://127.0.0.1:8787', 'not a url'))).toBe(official);
  });
});
