import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ApiClient, ApiError } from '../api.js';
import { resolvePassword, runPassword } from './password.js';

describe('resolvePassword', () => {
  it('returns the password verbatim for normal values', () => {
    expect(resolvePassword('hunter2')).toBe('hunter2');
  });

  it('treats off/none/clear/remove as clearing the password', () => {
    expect(resolvePassword('off')).toBeNull();
    expect(resolvePassword('NONE')).toBeNull();
    expect(resolvePassword('clear')).toBeNull();
    expect(resolvePassword('remove')).toBeNull();
  });
});

describe.sequential('runPassword', () => {
  let tempDir: string;
  let configPath: string;
  let stdout: string[];
  const originalWrite = process.stdout.write;
  let exitCode: number | undefined;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'slidesfly-password-'));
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
      setPasswordOwned: vi.fn().mockResolvedValue({ deck_id: 'owned-deck-id', protected: true }),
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

  it('requires an api key', async () => {
    const api = mockApiClient();
    await expect(runPassword('owned-deck-id', 'secret', { json: true }, { api })).rejects.toThrow(
      'exit',
    );
    expect(exitCode).toBe(1);
    expect(JSON.parse(stdout.join('')).error.code).toBe('AUTH_REQUIRED');
    expect(api.setPasswordOwned).not.toHaveBeenCalled();
  });

  it('sets a password for an owned deck', async () => {
    await writeFile(
      configPath,
      `${JSON.stringify({ api_key: 'sk_test_key', anon_decks: [] })}\n`,
      'utf8',
    );
    const api = mockApiClient();
    await expect(runPassword('owned-deck-id', 'secret', { json: true }, { api })).rejects.toThrow(
      'exit',
    );
    expect(exitCode).toBe(0);
    expect(api.setPasswordOwned).toHaveBeenCalledWith('owned-deck-id', 'secret', 'sk_test_key');
    expect(JSON.parse(stdout.join('')).ok).toBe(true);
  });

  it('clears a password with off', async () => {
    await writeFile(
      configPath,
      `${JSON.stringify({ api_key: 'sk_test_key', anon_decks: [] })}\n`,
      'utf8',
    );
    const api = mockApiClient();
    await expect(runPassword('owned-deck-id', 'off', { json: true }, { api })).rejects.toThrow(
      'exit',
    );
    expect(api.setPasswordOwned).toHaveBeenCalledWith('owned-deck-id', null, 'sk_test_key');
  });

  it('surfaces FORBIDDEN from the API (free plan)', async () => {
    await writeFile(
      configPath,
      `${JSON.stringify({ api_key: 'sk_test_key', anon_decks: [] })}\n`,
      'utf8',
    );
    const api = mockApiClient({
      setPasswordOwned: vi
        .fn()
        .mockRejectedValue(
          new ApiError('FORBIDDEN', 'The "password" feature requires the Pro plan'),
        ),
    });
    await expect(runPassword('owned-deck-id', 'secret', { json: true }, { api })).rejects.toThrow(
      'exit',
    );
    expect(exitCode).toBe(1);
    expect(JSON.parse(stdout.join('')).error.code).toBe('FORBIDDEN');
  });
});
