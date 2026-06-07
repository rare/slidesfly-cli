import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ApiClient, ApiError } from '../api.js';
import { type AnonDeckEntry, addAnonDeck } from '../config.js';
import { runVisibility } from './visibility.js';

const sampleEntry: AnonDeckEntry = {
  deck_id: 'deck12345678901234567890',
  claim_token: 'secret-token',
  title: 'My Deck',
  url: 'https://slidesfly.xyz/d/deck12345678901234567890',
  created_at: '2026-05-25T12:00:00.000Z',
};

describe.sequential('runVisibility', () => {
  let tempDir: string;
  let configPath: string;
  let stdout: string[];
  const originalWrite = process.stdout.write;
  const originalIsTTY = process.stdout.isTTY;
  let exitCode: number | undefined;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'slidesfly-visibility-'));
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
    Object.defineProperty(process.stdout, 'isTTY', {
      value: originalIsTTY,
      configurable: true,
    });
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
      setVisibilityOwned: vi.fn().mockResolvedValue({
        deck_id: 'owned-deck-id',
        visibility: 'public',
      }),
      setExpiryOwned: vi.fn(),
      setPasswordOwned: vi.fn(),
      setAllowlistOwned: vi.fn(),
      deleteAnon: vi.fn(),
      updateAnon: vi.fn(),
      visibilityAnon: vi
        .fn()
        .mockRejectedValue(
          new ApiError(
            'ANONYMOUS_LIMITED',
            'Anonymous decks cannot change visibility',
            undefined,
            'slidesfly login',
          ),
        ),
      claimBatch: vi.fn(),
      exchangeCliAuth: vi.fn(),
      registerDeviceAuth: vi.fn(),
      exchangeDeviceCode: vi.fn(),
      ...overrides,
    };
  }

  it('requires auth when deck is not in local config and no api key', async () => {
    await expect(
      runVisibility('missing', 'public', { json: true }, { api: mockApiClient() }),
    ).rejects.toThrow('exit');
    expect(exitCode).toBe(1);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.error.code).toBe('AUTH_REQUIRED');
  });

  it('calls visibilityAnon and surfaces ANONYMOUS_LIMITED with hint', async () => {
    await addAnonDeck(sampleEntry);
    const api = mockApiClient();

    await expect(
      runVisibility(sampleEntry.deck_id, 'public', { json: true }, { api }),
    ).rejects.toThrow('exit');
    expect(exitCode).toBe(1);

    expect(api.visibilityAnon).toHaveBeenCalledWith(
      sampleEntry.deck_id,
      sampleEntry.claim_token,
      'public',
    );

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.error).toEqual({
      code: 'ANONYMOUS_LIMITED',
      message: 'Anonymous decks cannot change visibility',
      hint: 'slidesfly login',
    });
  });

  it('changes owned deck visibility when api_key is configured', async () => {
    await writeFile(
      configPath,
      `${JSON.stringify({ api_key: 'sk_test_key', anon_decks: [] })}\n`,
      'utf8',
    );
    const api = mockApiClient();

    await expect(runVisibility('owned-deck-id', 'public', { json: true }, { api })).rejects.toThrow(
      'exit',
    );
    expect(exitCode).toBe(0);

    expect(api.setVisibilityOwned).toHaveBeenCalledWith('owned-deck-id', 'public', 'sk_test_key');
    expect(api.visibilityAnon).not.toHaveBeenCalled();

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.ok).toBe(true);
    expect(parsed.data).toEqual({ deck_id: 'owned-deck-id', visibility: 'public' });
  });
});
