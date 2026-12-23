import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { ExecutionContext } from '@cloudflare/workers-types';
import worker from '../../worker';
import type { CloudflareEnv } from '@/lib/cloudflare/types';
import { SLOW_MODE_HEADER, SLOW_MODE_PROFILES, slowModeActiveAt, slowModeConfig, slowModeDelayMs, slowPeriod, withSlowMode } from '@/lib/slow-mode';

const LOCAL = 'http://127.0.0.1:8801';
const ok = () => Promise.resolve(new Response('ok', { status: 201, headers: { 'X-Test': 'kept' } }));

describe('slowModeConfig', () => {
  it('is off by default and with NORMAL', () => {
    expect(slowModeConfig({ APP_BASE_URL: LOCAL }).enabled).toBe(false);
    expect(slowModeConfig({ APP_BASE_URL: LOCAL, SLOW_MODE_PROFILE: 'NORMAL' }).enabled).toBe(false);
    expect(slowModeConfig({ APP_BASE_URL: LOCAL, SLOW_MODE_ENABLED: 'true', SLOW_MODE_PROFILE: 'normal' }).enabled).toBe(false);
  });

  it('SLOW_MODE_ENABLED=true alone means the 10x EXTREME profile', () => {
    expect(slowModeConfig({ APP_BASE_URL: LOCAL, SLOW_MODE_ENABLED: 'true' }))
      .toEqual({ enabled: true, profile: 'EXTREME', multiplier: 10, minDelayMs: 200, maxDelayMs: 10_000 });
  });

  it('selects SLOW (3x) and EXTREME (10x) profiles, case-insensitively', () => {
    expect(slowModeConfig({ APP_BASE_URL: LOCAL, SLOW_MODE_PROFILE: 'slow' })).toMatchObject({ enabled: true, ...SLOW_MODE_PROFILES.SLOW });
    expect(slowModeConfig({ APP_BASE_URL: LOCAL, SLOW_MODE_PROFILE: 'EXTREME' }).multiplier).toBe(10);
    expect(SLOW_MODE_PROFILES.SLOW.multiplier).toBe(3);
  });

  it('SLOW_MODE_ENABLED=false wins over a profile', () => {
    expect(slowModeConfig({ APP_BASE_URL: LOCAL, SLOW_MODE_PROFILE: 'EXTREME', SLOW_MODE_ENABLED: 'false' }).enabled).toBe(false);
  });

  it('explicit numbers override the profile and are clamped', () => {
    expect(slowModeConfig({ APP_BASE_URL: LOCAL, SLOW_MODE_ENABLED: '1', SLOW_MODE_MULTIPLIER: '5',
      SLOW_MODE_MIN_DELAY_MS: '50', SLOW_MODE_MAX_DELAY_MS: '900' })).toMatchObject({ multiplier: 5, minDelayMs: 50, maxDelayMs: 900 });
    expect(slowModeConfig({ APP_BASE_URL: LOCAL, SLOW_MODE_ENABLED: '1', SLOW_MODE_MAX_DELAY_MS: '99999999' }).maxDelayMs).toBe(30_000);
    expect(slowModeConfig({ APP_BASE_URL: LOCAL, SLOW_MODE_ENABLED: '1', SLOW_MODE_MULTIPLIER: 'abc' }).multiplier).toBe(10);
    // max never below min
    expect(slowModeConfig({ APP_BASE_URL: LOCAL, SLOW_MODE_ENABLED: '1', SLOW_MODE_MIN_DELAY_MS: '500', SLOW_MODE_MAX_DELAY_MS: '100' }).maxDelayMs).toBe(500);
  });

  it('activates on any host, production included, when configured', () => {
    for (const base of ['https://uradynamo.fi', 'https://uradynamo-rc-preview.t3jato02.workers.dev', undefined]) {
      expect(slowModeConfig({ APP_BASE_URL: base, SLOW_MODE_ENABLED: 'true', SLOW_MODE_PROFILE: 'EXTREME' }).enabled).toBe(true);
    }
  });
});

describe('slowModeDelayMs', () => {
  const extreme = slowModeConfig({ APP_BASE_URL: LOCAL, SLOW_MODE_PROFILE: 'EXTREME' });
  it('adds (multiplier - 1) × elapsed, clamped to min and max', () => {
    expect(slowModeDelayMs(extreme, 100)).toBe(900);
    expect(slowModeDelayMs(extreme, 3)).toBe(200);
    expect(slowModeDelayMs(extreme, 5_000)).toBe(10_000);
    expect(slowModeDelayMs(extreme, -5)).toBe(200);
  });
  it('is zero when disabled', () => {
    expect(slowModeDelayMs(slowModeConfig({ APP_BASE_URL: LOCAL }), 1_000)).toBe(0);
  });
});

describe('VARYING schedule', () => {
  const vars = { SLOW_MODE_ENABLED: 'true', SLOW_MODE_SCHEDULE: 'varying' };
  const MIN = 60_000, DAY = 1_440 * MIN, start = Date.UTC(2026, 11, 23);

  it('is always slow without a schedule', () => {
    for (let t = start; t < start + DAY; t += 15 * MIN) expect(slowModeActiveAt({}, t)).toBe(true);
  });

  it('is slow for part of every day, about half overall, at times that change from day to day', () => {
    const days = Array.from({ length: 365 }, (_, d) =>
      Array.from({ length: 288 }, (_, i) => slowModeActiveAt(vars, start + d * DAY + i * 5 * MIN)));
    const share = days.map(day => day.filter(Boolean).length / day.length);
    expect(Math.min(...share)).toBeGreaterThanOrEqual(0.2);
    expect(Math.max(...share)).toBeLessThanOrEqual(0.8);
    const mean = share.reduce((a, b) => a + b) / share.length;
    expect(mean).toBeGreaterThan(0.45);
    expect(mean).toBeLessThan(0.55);
    expect(new Set(days.map(day => day.join())).size).toBe(365);
  });

  it('slow periods last 1–3 h', () => {
    for (let t = start; t < start + 365 * DAY; t += 240 * MIN) {
      const { startMs, endMs } = slowPeriod(t);
      expect(endMs - startMs).toBeGreaterThanOrEqual(60 * MIN);
      expect(endMs - startMs).toBeLessThanOrEqual(180 * MIN);
      expect(startMs).toBeGreaterThanOrEqual(t);
      expect(endMs).toBeLessThanOrEqual(t + 240 * MIN);
    }
  });

  it('withSlowMode delays only inside the slow period', async () => {
    const { startMs, endMs } = slowPeriod(start);
    for (const [at, slow] of [[startMs - 1, false], [startMs, true], [endMs - 1, true], [endMs, false]] as const) {
      const wait = vi.fn(() => Promise.resolve());
      const response = await withSlowMode(new Request(`${LOCAL}/x`), vars, ok, wait, () => at);
      expect(wait).toHaveBeenCalledTimes(slow ? 1 : 0);
      expect(response.headers.has(SLOW_MODE_HEADER)).toBe(slow);
    }
  });
});

describe('withSlowMode', () => {
  const vars = { APP_BASE_URL: LOCAL, SLOW_MODE_PROFILE: 'EXTREME' };

  it('waits the computed delay and keeps status, body and headers', async () => {
    const wait = vi.fn(() => Promise.resolve());
    let t = 0;
    const response = await withSlowMode(new Request(`${LOCAL}/api/health`), vars, () => { t += 100; return ok(); }, wait, () => t);
    expect(wait).toHaveBeenCalledOnce();
    expect(wait).toHaveBeenCalledWith(900);
    expect(response.status).toBe(201);
    expect(response.headers.get('X-Test')).toBe('kept');
    expect(response.headers.get(SLOW_MODE_HEADER)).toBe('900');
    expect(await response.text()).toBe('ok');
  });

  it('does nothing when disabled', async () => {
    const wait = vi.fn(() => Promise.resolve());
    const response = await withSlowMode(new Request(`${LOCAL}/x`), { APP_BASE_URL: LOCAL }, ok, wait);
    expect(wait).not.toHaveBeenCalled();
    expect(response.headers.get(SLOW_MODE_HEADER)).toBeNull();
  });

  it('passes handler errors through without waiting', async () => {
    const wait = vi.fn(() => Promise.resolve());
    await expect(withSlowMode(new Request(`${LOCAL}/x`), vars, () => Promise.reject(new Error('boom')), wait)).rejects.toThrow('boom');
    expect(wait).not.toHaveBeenCalled();
  });
});

describe('worker.ts applies Slow Mode once', () => {
  const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
  const env = (base: string, extra: Partial<CloudflareEnv> = {}) =>
    ({ APP_BASE_URL: base, SLOW_MODE_ENABLED: 'true', SLOW_MODE_MIN_DELAY_MS: '20', SLOW_MODE_MAX_DELAY_MS: '20', ...extra }) as CloudflareEnv;

  it('delays a local page response and marks it', async () => {
    const started = Date.now();
    const response = await worker.fetch(new Request(`${LOCAL}/palvelut`), env(LOCAL), ctx);
    expect(response.status).toBe(200);
    expect(response.headers.get(SLOW_MODE_HEADER)).toBe('20');
    expect(Date.now() - started).toBeGreaterThanOrEqual(18);
  });

  it('delays a production-host response when configured', async () => {
    const response = await worker.fetch(new Request('https://uradynamo.fi/palvelut'), env('https://uradynamo.fi'), ctx);
    expect(response.headers.get(SLOW_MODE_HEADER)).toBe('20');
  });

  it('does nothing without the variables', async () => {
    const response = await worker.fetch(new Request('https://uradynamo.fi/palvelut'), { APP_BASE_URL: 'https://uradynamo.fi' } as CloudflareEnv, ctx);
    expect(response.headers.get(SLOW_MODE_HEADER)).toBeNull();
  });
});

describe('Slow Mode in the Wrangler configs', () => {
  it('production runs 20x (owner decision 2026-12-22), capped at 10 s; preview and local configs set nothing', () => {
    const production = readFileSync('wrangler.production.jsonc', 'utf8');
    const vars = JSON.parse(/"vars":\s*(\{[^}]*\})/.exec(production)![1]);
    // The booking form's requests time out after 10-15 s, so the cap must not grow.
    expect(slowModeConfig(vars)).toEqual({ enabled: true, profile: 'EXTREME', multiplier: 20, minDelayMs: 400, maxDelayMs: 10_000 });
    expect(vars.SLOW_MODE_SCHEDULE).toBe('VARYING');
    for (const file of ['wrangler.rc-preview.jsonc', 'wrangler.jsonc']) {
      expect(readFileSync(file, 'utf8')).not.toMatch(/SLOW_MODE/);
    }
  });
});
