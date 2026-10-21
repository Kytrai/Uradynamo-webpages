/**
 * Admin password hashing with WebCrypto PBKDF2-SHA256 (available in Workers
 * and Node). Stored format: pbkdf2-sha256$<iterations>$<salt b64>$<hash b64>.
 * 100 000 iterations is the maximum the Workers runtime allows.
 */
export const PASSWORD_ITERATIONS = 100_000;
const SALT_BYTES = 16, HASH_BITS = 256;

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (value: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(value), c => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, HASH_BITS));
}

export async function hashPassword(password: string, salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES)), iterations = PASSWORD_ITERATIONS) {
  return `pbkdf2-sha256$${iterations}$${b64(salt)}$${b64(await derive(password, salt, iterations))}`;
}

function equal(a: Uint8Array, b: Uint8Array) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iter, salt, hash] = stored.split('$');
  const iterations = Number(iter);
  if (scheme !== 'pbkdf2-sha256' || !Number.isInteger(iterations) || iterations < 10_000 || iterations > PASSWORD_ITERATIONS || !salt || !hash) return false;
  try {
    return equal(await derive(password, unb64(salt), iterations), unb64(hash));
  } catch {
    return false;
  }
}

/** Spends the same time as a real check, so unknown accounts are not revealed by timing. */
// Public timing fixture, never an account credential. Precomputed from the same
// 100k-iteration algorithm, the literal 'timing-equaliser' and a zero-byte salt.
// Unknown users now spend exactly one password check even on a cold isolate,
// rather than hashing the dummy and checking it (two expensive derivations).
const dummy = `pbkdf2-sha256$${PASSWORD_ITERATIONS}$AAAAAAAAAAAAAAAAAAAAAA==$HGbbEtkD+DEjqF4EeYIQquzdj3d/3doDBuQpOXqd2mg=`;
export async function burnPasswordCheck(password: string) {
  await verifyPassword(password, dummy);
}

const COMMON = new Set([
  'salasana1234', 'salasana12345', 'password1234', 'password12345', 'qwertyuiop12', '123456789012', '1234567890123',
  'uradynamo123', 'uradynamo1234', 'uradynamo2026', 'admin1234567', 'administrator', 'yllapito1234', 'qwerty123456',
]);

export type PasswordProblem = 'password_too_short' | 'password_too_long' | 'password_too_common' | 'password_contains_email';

/** Plain rules a non-technical admin can follow: 12+ characters, not obvious. */
export function passwordProblem(password: string, email = ''): PasswordProblem | null {
  const length = [...password].length;
  if (length < 12) return 'password_too_short';
  if (length > 128) return 'password_too_long';
  const lower = password.toLowerCase();
  if (COMMON.has(lower) || new Set(lower).size < 5) return 'password_too_common';
  const local = email.toLowerCase().split('@')[0] ?? '';
  if (local.length >= 4 && lower.includes(local)) return 'password_contains_email';
  return null;
}
