import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ApiClient, ApiError, type PublishOwnedResult } from '../api.js';
import { loadConfig, setApiKey } from '../config.js';
import { runPublish } from './publish.js';

const sampleApiResult = {
  deck_id: 'deck12345678901234567890',
  version_id: 'version-uuid',
  url: 'https://slidesfly.xyz/d/deck12345678901234567890',
  claim_token: 'secret-claim-token',
  title: 'My Deck',
  visibility: 'unlisted',
  size_bytes: 42,
  format: 'single_file' as const,
  anonymous: true as const,
  warnings: [{ code: 'ANONYMOUS_LOCAL_ONLY', message: 'Login to claim' }],
};

const sampleOwnedResult: PublishOwnedResult = {
  deck_id: 'deck12345678901234567890',
  version_id: 'version-uuid',
  url: 'https://slidesfly.xyz/d/deck12345678901234567890',
  title: 'My Deck',
  visibility: 'public',
  size_bytes: 42,
  format: 'single_file',
  anonymous: false,
};

describe.sequential('runPublish', () => {
  let tempDir: string;
  let htmlPath: string;
  let configPath: string;
  const originalConfigEnv = process.env.SLIDESFLY_CONFIG_PATH;
  let stdout: string[];
  const originalWrite = process.stdout.write;
  const originalIsTTY = process.stdout.isTTY;
  let exitCode: number | undefined;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'slidesfly-publish-'));
    htmlPath = join(tempDir, 'deck.html');
    configPath = join(tempDir, 'config.json');
    vi.stubEnv('SLIDESFLY_CONFIG_PATH', configPath);
    await writeFile(htmlPath, '<!DOCTYPE html><html></html>', 'utf8');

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
    vi.unstubAllEnvs();
    await rm(tempDir, { recursive: true, force: true });
  });

  function mockApiClient(overrides?: Partial<ApiClient>): ApiClient {
    return {
      publishAnonymous: vi.fn().mockResolvedValue(sampleApiResult),
      publishOwned: vi.fn().mockResolvedValue(sampleOwnedResult),
      updateOwned: vi.fn().mockResolvedValue({
        deck_id: sampleOwnedResult.deck_id,
        version_id: 'version-uuid-2',
        version: 2,
        size_bytes: 50,
        sha256: 'def456',
        title: sampleOwnedResult.title,
      }),
      deleteOwned: vi.fn(),
      setVisibilityOwned: vi.fn(),
      setExpiryOwned: vi.fn(),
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

  it('rejects non-html files', async () => {
    const txtPath = join(tempDir, 'deck.txt');
    await writeFile(txtPath, 'not html', 'utf8');

    await expect(runPublish(txtPath, { json: true }, { api: mockApiClient() })).rejects.toThrow(
      'exit',
    );
    expect(exitCode).toBe(1);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe('INVALID_FILE');
  });

  it('rejects .zip publish without login', async () => {
    const zipPath = join(tempDir, 'deck.zip');
    await writeFile(zipPath, 'PK\u0003\u0004 fake zip', 'utf8');

    await expect(runPublish(zipPath, { json: true }, { api: mockApiClient() })).rejects.toThrow(
      'exit',
    );
    expect(exitCode).toBe(1);
    expect(JSON.parse(stdout.join('')).error.code).toBe('INVALID_FILE');
  });

  it('publishes a .zip as an owned deck when logged in', async () => {
    await writeFile(
      configPath,
      `${JSON.stringify({ api_key: 'sk_test_key', anon_decks: [] })}\n`,
      'utf8',
    );
    const zipPath = join(tempDir, 'deck.zip');
    await writeFile(zipPath, 'PK\u0003\u0004 fake zip', 'utf8');
    const api = mockApiClient();

    await expect(runPublish(zipPath, { json: true }, { api })).rejects.toThrow('exit');
    expect(exitCode).toBe(0);
    expect(api.publishOwned).toHaveBeenCalled();
  });

  it('rejects missing files', async () => {
    await expect(
      runPublish(join(tempDir, 'missing.html'), { json: true }, { api: mockApiClient() }),
    ).rejects.toThrow('exit');
    expect(exitCode).toBe(1);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.error.code).toBe('FILE_NOT_FOUND');
  });

  it('publishes html, saves config, and outputs json with claim_token', async () => {
    const api = mockApiClient();

    await expect(runPublish(htmlPath, { json: true, title: 'My Deck' }, { api })).rejects.toThrow(
      'exit',
    );
    expect(exitCode).toBe(0);

    expect(api.publishAnonymous).toHaveBeenCalledWith(
      expect.objectContaining({
        filePath: htmlPath,
        filename: 'deck.html',
        title: 'My Deck',
      }),
    );

    const config = await loadConfig();
    expect(config.anon_decks).toHaveLength(1);
    expect(config.anon_decks[0]).toMatchObject({
      deck_id: sampleApiResult.deck_id,
      claim_token: sampleApiResult.claim_token,
      title: sampleApiResult.title,
      url: sampleApiResult.url,
    });
    expect(config.anon_decks[0]?.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.ok).toBe(true);
    expect(parsed.data.claim_token).toBe('secret-claim-token');
    expect(parsed.data.url).toBe(sampleApiResult.url);
    expect(parsed.warnings).toEqual(sampleApiResult.warnings);
  });

  it('prints human output without claim_token on TTY', async () => {
    Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });
    const api = mockApiClient();

    await expect(runPublish(htmlPath, {}, { api })).rejects.toThrow('exit');
    expect(exitCode).toBe(0);

    const output = stdout.join('');
    expect(output).toContain(sampleApiResult.url);
    expect(output).toContain('Login to claim');
    expect(output).not.toContain('secret-claim-token');
  });

  it('surfaces ApiError via exitError', async () => {
    const api = mockApiClient({
      publishAnonymous: vi
        .fn()
        .mockRejectedValue(
          new ApiError(
            'QUOTA_EXCEEDED',
            'Daily anonymous publish limit reached',
            undefined,
            'slidesfly login',
          ),
        ),
    });

    await expect(runPublish(htmlPath, { json: true }, { api })).rejects.toThrow('exit');
    expect(exitCode).toBe(1);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.error).toEqual({
      code: 'QUOTA_EXCEEDED',
      message: 'Daily anonymous publish limit reached',
      hint: 'slidesfly login',
    });
  });

  it('uses publishOwned when api_key is configured and does not save anon deck', async () => {
    await writeFile(
      configPath,
      `${JSON.stringify({ api_key: 'sk_test_key', anon_decks: [] })}\n`,
      'utf8',
    );
    const api = mockApiClient();

    await expect(
      runPublish(htmlPath, { json: true, title: 'My Deck', visibility: 'public' }, { api }),
    ).rejects.toThrow('exit');
    expect(exitCode).toBe(0);

    expect(api.publishOwned).toHaveBeenCalledWith(
      expect.objectContaining({
        filename: 'deck.html',
        title: 'My Deck',
        visibility: 'public',
      }),
      'sk_test_key',
    );
    expect(api.publishAnonymous).not.toHaveBeenCalled();

    const config = await loadConfig();
    expect(config.anon_decks).toEqual([]);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.ok).toBe(true);
    expect(parsed.data.anonymous).toBe(false);
    expect(parsed.data.url).toBe(sampleOwnedResult.url);
    expect(parsed.data).not.toHaveProperty('claim_token');
  });

  it('uses updateOwned when --id is set and api_key is configured', async () => {
    await setApiKey('sk_test_key');
    const api = mockApiClient();

    await expect(
      runPublish(htmlPath, { json: true, deckId: sampleOwnedResult.deck_id }, { api }),
    ).rejects.toThrow('exit');
    expect(exitCode).toBe(0);

    expect(api.updateOwned).toHaveBeenCalledWith(
      sampleOwnedResult.deck_id,
      expect.any(Buffer),
      'deck.html',
      'sk_test_key',
    );
    expect(api.publishOwned).not.toHaveBeenCalled();
    expect(api.publishAnonymous).not.toHaveBeenCalled();

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.ok).toBe(true);
    expect(parsed.data.version).toBe(2);
  });

  it('requires api_key when --id is set without login', async () => {
    const api = mockApiClient();

    await expect(
      runPublish(htmlPath, { json: true, deckId: sampleOwnedResult.deck_id }, { api }),
    ).rejects.toThrow('exit');
    expect(exitCode).toBe(1);

    expect(api.updateOwned).not.toHaveBeenCalled();

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.error.code).toBe('AUTH_REQUIRED');
  });
});
