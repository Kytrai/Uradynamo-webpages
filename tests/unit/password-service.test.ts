import { describe, expect, it, vi } from 'vitest';
import { passwordService, type PasswordCryptoRpc } from '@/lib/cloudflare/password-service';
import type { CloudflareEnv } from '@/lib/cloudflare/types';

describe('private password RPC boundary', () => {
  it('fails closed when the namespace is missing', () => {
    expect(() => passwordService({} as CloudflareEnv)).toThrow('password_service_unavailable');
  });
  it('propagates a negative password result without accepting it', async () => {
    const verify = vi.fn().mockResolvedValue(false);
    const getByName = vi.fn().mockReturnValue({verify});
    const service = passwordService({PASSWORD_CRYPTO:{getByName}} as unknown as CloudflareEnv);
    expect(await service.verify('secret', 'stored')).toBe(false);
    expect(verify).toHaveBeenCalledExactlyOnceWith('secret','stored');
    expect(getByName.mock.calls[0][0]).toMatch(/^password-(?:[0-9]|1[0-5])$/);
  });
  it('fails closed on quota or RPC failure for every operation without leaking the error', async () => {
    const fail = async () => { throw new Error('provider quota with private details'); };
    const stub: PasswordCryptoRpc = {verify:fail,hash:fail,burn:fail};
    const service = passwordService({PASSWORD_CRYPTO:{getByName:()=>stub}} as unknown as CloudflareEnv);
    for (const operation of [()=>service.verify('secret','stored'),()=>service.hash('secret'),()=>service.burn('secret')]) {
      await expect(operation()).rejects.toMatchObject({code:'password_service_unavailable',status:503});
    }
  });
});
