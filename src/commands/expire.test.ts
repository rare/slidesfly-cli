import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ApiClient, ApiError } from '../api.js';
import { resolveExpiry, runExpire } from './expire.js';

const NOW = Date.UTC(2026, 5, 1, 0, 0, 0);

describe('resolveExpiry', () => {
  it('converts durations to a future ISO timestamp', () => {
    expect(resolveExpiry('7d', NOW)).toBe(new Date(NOW + 7 * 86400000).toISOString());
    expect(resolveExpiry('24h', NOW)).toBe(new Date(NOW + 86400000).toISOString());
    expect(resolveExpiry('30m', NOW)).toBe(new Date(NOW + 1800000).toISOString());
    expect(resolveExpiry('2w', NOW)).toBe(new Date(NOW + 14 * 86400000).toISOString());
  });

  it('treats off/none/clear as a request to clear expiry', () => {
    expect(resolveExpiry('off', NOW)).toBeNull();
    expect(resolveExpiry('NONE', NOW)).toBeNull();
    expect(resolveExpiry('clear', NOW)).toBeNull();
  });

  it('accepts a future ISO-8601 timestamp', () => {
    const iso = new Date(NOW + 86400000).toISOString();
    expect(resolveExpiry(iso, NOW)).toBe(iso);
  });

  it('returns undefined for past or invalid values', () => {
    expect(resolveExpiry('2020-01-01T00:00:00.000Z', NOW)).toBeUndefined();
    expect(resolveExpiry('0d', NOW)).toBeUndefined();
    expect(resolveExpiry('soon', NOW)).toBeUndefined();
  });
});

describe.sequential('runExpire', () => {
  let tempDir: string;
  let configPath: string;
  let stdout: string[];
  const originalWrite = process.stdout.write;
  let exitCode: number | undefined;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'slidesfly-expire-'));
    configPath = join(tempDir, 'config.json');
    vi.stubEnv('SLIDESFLY_CONFIG_PATH', configPath);
    await writeFile(configPath, '{"anon_decks":[]}\n', 'utf8');

    stdout = [];
    exitCode = undefined;
    process.stdout.write = ((chunk: string | Uint8Array) => {
      stdout.push(String(chunk));
      return true;
    }) as typeof process.stdout.write;
    vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      exitCode = code;
      throw new Error('exit');
    }) as never);
  });

  afterEach(async () => {
    process.stdout.write = originalWrite;
    vi.restoreAllMocks();
    await rm(tempDir, { recursive: true, force: true });
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  function mockApiClient(overrides?: Partial<ApiClient>): ApiClient {
    return {
      publishAnonymous: vi.fn(),
      publishOwned: vi.fn(),
      updateOwned: vi.fn(),
      deleteOwned: vi.fn(),
      setVisibilityOwned: vi.fn(),
      setExpiryOwned: vi.fn().mockResolvedValue({
        deck_id: 'owned-deck-id',
        expires_at: '2026-06-08T00:00:00.000Z',
      }),
      setPasswordOwned: vi.fn(),
      setAllowlistOwned: vi.fn(),
      deleteAnon: vi.fn(),
      updateAnon: vi.fn(),
      visibilityAnon: vi.fn(),
      claimBatch: vi.fn(),
      exchangeCliAuth: vi.fn(),
      registerDeviceAuth: vi.fn(),
      exchangeDeviceCode: vi.fn(),
      ...overrides,
    };
  }

  it('rejects an invalid expiry argument without calling the API', async () => {
    const api = mockApiClient();
    await expect(
      runExpire('owned-deck-id', 'soon', { json: true }, { api, now: () => NOW }),
    ).rejects.toThrow('exit');
    expect(exitCode).toBe(1);
    expect(api.setExpiryOwned).not.toHaveBeenCalled();
    expect(JSON.parse(stdout.join('')).error.code).toBe('INVALID_ARGUMENT');
  });

  it('requires an api key', async () => {
    const api = mockApiClient();
    await expect(
      runExpire('owned-deck-id', '7d', { json: true }, { api, now: () => NOW }),
    ).rejects.toThrow('exit');
    expect(exitCode).toBe(1);
    expect(JSON.parse(stdout.join('')).error.code).toBe('AUTH_REQUIRED');
  });

  it('sets expiry for an owned deck when api key is configured', async () => {
    await writeFile(
      configPath,
      `${JSON.stringify({ api_key: 'sk_test_key', anon_decks: [] })}\n`,
      'utf8',
    );
    const api = mockApiClient();
    await expect(
      runExpire('owned-deck-id', '7d', { json: true }, { api, now: () => NOW }),
    ).rejects.toThrow('exit');
    expect(exitCode).toBe(0);
    expect(api.setExpiryOwned).toHaveBeenCalledWith(
      'owned-deck-id',
      new Date(NOW + 7 * 86400000).toISOString(),
      'sk_test_key',
    );
    expect(JSON.parse(stdout.join('')).ok).toBe(true);
  });

  it('surfaces FORBIDDEN from the API (free plan)', async () => {
    await writeFile(
      configPath,
      `${JSON.stringify({ api_key: 'sk_test_key', anon_decks: [] })}\n`,
      'utf8',
    );
    const api = mockApiClient({
      setExpiryOwned: vi
        .fn()
        .mockRejectedValue(
          new ApiError('FORBIDDEN', 'The "expires" feature requires the Pro plan'),
        ),
    });
    await expect(
      runExpire('owned-deck-id', '7d', { json: true }, { api, now: () => NOW }),
    ).rejects.toThrow('exit');
    expect(exitCode).toBe(1);
    expect(JSON.parse(stdout.join('')).error.code).toBe('FORBIDDEN');
  });
});
