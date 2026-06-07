import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ApiClient, ApiError } from '../api.js';
import { resolveAllowlist, runAllowlist } from './allowlist.js';

describe('resolveAllowlist', () => {
  it('returns the emails verbatim for normal values', () => {
    expect(resolveAllowlist(['a@x.com', 'b@y.com'])).toEqual(['a@x.com', 'b@y.com']);
  });

  it('treats a single off/none/clear/remove as clearing the allowlist', () => {
    expect(resolveAllowlist(['off'])).toBeNull();
    expect(resolveAllowlist(['NONE'])).toBeNull();
    expect(resolveAllowlist(['clear'])).toBeNull();
    expect(resolveAllowlist(['remove'])).toBeNull();
  });

  it('does not treat off as clear when combined with other values', () => {
    expect(resolveAllowlist(['off', 'a@x.com'])).toEqual(['off', 'a@x.com']);
  });
});

describe.sequential('runAllowlist', () => {
  let tempDir: string;
  let configPath: string;
  let stdout: string[];
  const originalWrite = process.stdout.write;
  let exitCode: number | undefined;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'slidesfly-allowlist-'));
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
      setExpiryOwned: vi.fn(),
      setPasswordOwned: vi.fn(),
      setAllowlistOwned: vi.fn().mockResolvedValue({ deck_id: 'owned-deck-id', count: 2 }),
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

  it('requires an api key', async () => {
    const api = mockApiClient();
    await expect(
      runAllowlist('owned-deck-id', ['a@x.com'], { json: true }, { api }),
    ).rejects.toThrow('exit');
    expect(exitCode).toBe(1);
    expect(JSON.parse(stdout.join('')).error.code).toBe('AUTH_REQUIRED');
    expect(api.setAllowlistOwned).not.toHaveBeenCalled();
  });

  it('sets an allowlist for an owned deck', async () => {
    await writeFile(
      configPath,
      `${JSON.stringify({ api_key: 'sk_test_key', anon_decks: [] })}\n`,
      'utf8',
    );
    const api = mockApiClient();
    await expect(
      runAllowlist('owned-deck-id', ['a@x.com', 'b@y.com'], { json: true }, { api }),
    ).rejects.toThrow('exit');
    expect(exitCode).toBe(0);
    expect(api.setAllowlistOwned).toHaveBeenCalledWith(
      'owned-deck-id',
      ['a@x.com', 'b@y.com'],
      'sk_test_key',
    );
    expect(JSON.parse(stdout.join('')).ok).toBe(true);
  });

  it('clears an allowlist with off', async () => {
    await writeFile(
      configPath,
      `${JSON.stringify({ api_key: 'sk_test_key', anon_decks: [] })}\n`,
      'utf8',
    );
    const api = mockApiClient();
    await expect(runAllowlist('owned-deck-id', ['off'], { json: true }, { api })).rejects.toThrow(
      'exit',
    );
    expect(api.setAllowlistOwned).toHaveBeenCalledWith('owned-deck-id', null, 'sk_test_key');
  });

  it('surfaces FORBIDDEN from the API (free plan)', async () => {
    await writeFile(
      configPath,
      `${JSON.stringify({ api_key: 'sk_test_key', anon_decks: [] })}\n`,
      'utf8',
    );
    const api = mockApiClient({
      setAllowlistOwned: vi
        .fn()
        .mockRejectedValue(
          new ApiError('FORBIDDEN', 'The "email_allowlist" feature requires the Pro plan'),
        ),
    });
    await expect(
      runAllowlist('owned-deck-id', ['a@x.com'], { json: true }, { api }),
    ).rejects.toThrow('exit');
    expect(exitCode).toBe(1);
    expect(JSON.parse(stdout.join('')).error.code).toBe('FORBIDDEN');
  });
});
