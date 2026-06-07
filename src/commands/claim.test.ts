import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ApiClient, ApiError } from '../api.js';
import { type AnonDeckEntry, addAnonDeck, loadConfig, setApiKey } from '../config.js';
import { runClaim } from './claim.js';

const deck1: AnonDeckEntry = {
  deck_id: 'deck11111111111111111111',
  claim_token: 'token-one',
  title: 'Deck One',
  url: 'https://slidesfly.xyz/d/deck11111111111111111111',
  created_at: '2026-05-25T12:00:00.000Z',
};

const deck2: AnonDeckEntry = {
  deck_id: 'deck22222222222222222222',
  claim_token: 'token-two',
  title: 'Deck Two',
  url: 'https://slidesfly.xyz/d/deck22222222222222222222',
  created_at: '2026-05-25T12:01:00.000Z',
};

describe.sequential('runClaim', () => {
  let tempDir: string;
  let configPath: string;
  let stdout: string[];
  const originalWrite = process.stdout.write;
  const originalIsTTY = process.stdout.isTTY;
  let exitCode: number | undefined;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'slidesfly-claim-'));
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
      setVisibilityOwned: vi.fn(),
      setExpiryOwned: vi.fn(),
      setPasswordOwned: vi.fn(),
      setAllowlistOwned: vi.fn(),
      deleteAnon: vi.fn(),
      updateAnon: vi.fn(),
      visibilityAnon: vi.fn(),
      claimBatch: vi.fn().mockResolvedValue({ claimed: [], failed: [] }),
      exchangeCliAuth: vi.fn(),
      registerDeviceAuth: vi.fn(),
      exchangeDeviceCode: vi.fn(),
      ...overrides,
    };
  }

  it('requires api_key in config', async () => {
    await addAnonDeck(deck1);

    await expect(runClaim(undefined, { json: true }, { api: mockApiClient() })).rejects.toThrow(
      'exit',
    );
    expect(exitCode).toBe(1);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.error.code).toBe('AUTH_REQUIRED');
    expect(parsed.error.hint).toContain('login');
  });

  it('returns empty claimed when no anon decks', async () => {
    await setApiKey('sk_test_key');

    await expect(runClaim(undefined, { json: true }, { api: mockApiClient() })).rejects.toThrow(
      'exit',
    );
    expect(exitCode).toBe(0);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.data.claimed).toEqual([]);
    expect(parsed.data.failed).toEqual([]);
  });

  it('claims all anon decks in one batch', async () => {
    await setApiKey('sk_test_key');
    await addAnonDeck(deck1);
    await addAnonDeck(deck2);

    const api = mockApiClient({
      claimBatch: vi.fn().mockResolvedValue({
        claimed: [deck1.deck_id, deck2.deck_id],
        failed: [],
      }),
    });

    await expect(runClaim(undefined, { json: true }, { api })).rejects.toThrow('exit');
    expect(exitCode).toBe(0);

    expect(api.claimBatch).toHaveBeenCalledWith(
      [
        { deck_id: deck1.deck_id, claim_token: deck1.claim_token },
        { deck_id: deck2.deck_id, claim_token: deck2.claim_token },
      ],
      'sk_test_key',
    );

    const config = await loadConfig();
    expect(config.anon_decks).toEqual([]);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.data.claimed).toEqual([deck1.deck_id, deck2.deck_id]);
    expect(parsed.data.failed).toEqual([]);
  });

  it('claims a single deck by id', async () => {
    await setApiKey('sk_test_key');
    await addAnonDeck(deck1);
    await addAnonDeck(deck2);

    const api = mockApiClient({
      claimBatch: vi.fn().mockResolvedValue({
        claimed: [deck1.deck_id],
        failed: [],
      }),
    });

    await expect(runClaim(deck1.deck_id, { json: true }, { api })).rejects.toThrow('exit');
    expect(exitCode).toBe(0);

    expect(api.claimBatch).toHaveBeenCalledWith(
      [{ deck_id: deck1.deck_id, claim_token: deck1.claim_token }],
      'sk_test_key',
    );

    const config = await loadConfig();
    expect(config.anon_decks).toEqual([deck2]);
  });

  it('errors when deck id is not in local config', async () => {
    await setApiKey('sk_test_key');

    await expect(runClaim('missing', { json: true }, { api: mockApiClient() })).rejects.toThrow(
      'exit',
    );
    expect(exitCode).toBe(1);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.error.code).toBe('NOT_FOUND');
  });

  it('removes only successfully claimed decks and keeps failed ones', async () => {
    await setApiKey('sk_test_key');
    await addAnonDeck(deck1);
    await addAnonDeck(deck2);

    const api = mockApiClient({
      claimBatch: vi.fn().mockResolvedValue({
        claimed: [deck1.deck_id],
        failed: [{ deck_id: deck2.deck_id, reason: 'invalid_token' }],
      }),
    });

    await expect(runClaim(undefined, { json: true }, { api })).rejects.toThrow('exit');
    expect(exitCode).toBe(0);

    const config = await loadConfig();
    expect(config.anon_decks).toEqual([deck2]);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.data.failed).toEqual([{ deck_id: deck2.deck_id, reason: 'invalid_token' }]);
  });

  it('surfaces ApiError via exitError', async () => {
    await setApiKey('sk_test_key');
    await addAnonDeck(deck1);

    const api = mockApiClient({
      claimBatch: vi
        .fn()
        .mockRejectedValue(new ApiError('UNAUTHORIZED', 'Invalid API key', undefined, 'login')),
    });

    await expect(runClaim(undefined, { json: true }, { api })).rejects.toThrow('exit');
    expect(exitCode).toBe(1);

    const config = await loadConfig();
    expect(config.anon_decks).toEqual([deck1]);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.error.code).toBe('UNAUTHORIZED');
  });
});
