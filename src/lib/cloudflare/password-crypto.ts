// @ts-expect-error Cloudflare runtime module is resolved by Wrangler at build time.
import { DurableObject } from 'cloudflare:workers';
import { burnPasswordCheck, hashPassword, verifyPassword } from './password';

function checkPassword(password: string) {
  // API requests are already bounded. This also bounds the private RPC surface;
  // permit existing Unicode passwords and the login API's 200-character cap.
  if (typeof password !== 'string' || password.length > 1024) throw new Error('invalid_password_input');
}

/** SQLite-backed Free namespace; deliberately never uses storage or logs input. */
export class PasswordCrypto extends DurableObject {
  async verify(password: string, stored: string): Promise<boolean> {
    checkPassword(password);
    if (typeof stored !== 'string' || stored.length > 512) return false;
    return verifyPassword(password, stored);
  }
  async hash(password: string): Promise<string> {
    checkPassword(password);
    return hashPassword(password);
  }
  async burn(password: string): Promise<void> {
    checkPassword(password);
    await burnPasswordCheck(password);
  }
}

