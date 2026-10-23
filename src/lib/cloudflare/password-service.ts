import { ApiError, type CloudflareEnv } from './types';

/** Private capability only. No HTTP endpoint, password persistence or CPU fallback. */
export interface PasswordCryptoRpc {
  verify(password: string, stored: string): Promise<boolean>;
  hash(password: string): Promise<string>;
  burn(password: string): Promise<void>;
}

export function passwordService(env: CloudflareEnv): PasswordCryptoRpc {
  if (!env.PASSWORD_CRYPTO) throw new ApiError('password_service_unavailable', 503);
  // A bounded set of instances; neither account identifiers nor passwords are
  // object names. Existing origin, Turnstile and D1 rate limits run before this.
  const shard = crypto.getRandomValues(new Uint8Array(1))[0] % 16;
  const stub = env.PASSWORD_CRYPTO.getByName(`password-${shard}`);
  const call = async <T>(operation: () => Promise<T>): Promise<T> => {
    try { return await operation(); }
    catch { throw new ApiError('password_service_unavailable', 503); }
  };
  return {
    verify: (password, stored) => call(() => stub.verify(password, stored)),
    hash: password => call(() => stub.hash(password)),
    burn: password => call(() => stub.burn(password)),
  };
}
