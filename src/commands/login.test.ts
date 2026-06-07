import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api.js';
import { loadConfig } from '../config.js';
import { runLogin } from './login.js';

describe.sequential('runLogin', () => {
  let tempDir: string;
  let configPath: string;
  let stdout: string[];
  const originalWrite = process.stdout.write;
  const originalIsTTY = process.stdout.isTTY;
  let exitCode: number | undefined;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'slidesfly-login-'));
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

  it('stores api key with --api-key flag', async () => {
    await expect(runLogin({ apiKey: 'sk_test_secret_key', json: true })).rejects.toThrow('exit');
    expect(exitCode).toBe(0);

    const config = await loadConfig();
    expect(config.api_key).toBe('sk_test_secret_key');

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.ok).toBe(true);
    expect(parsed.data.logged_in).toBe(true);
  });

  it('runs device code login when --code is set', async () => {
    const runDeviceLogin = vi.fn().mockResolvedValue({
      apiKey: 'sk_live_device_secret',
      prefix: 'sk_live_de',
    });
    const claimAnonDecks = vi.fn().mockResolvedValue({ claimed: [], failed: [] });

    await expect(
      runLogin({ code: true, json: true }, { runDeviceLogin, claimAnonDecks }),
    ).rejects.toThrow('exit');
    expect(exitCode).toBe(0);

    const config = await loadConfig();
    expect(config.api_key).toBe('sk_live_device_secret');
    expect(runDeviceLogin).toHaveBeenCalledOnce();
  });

  it('runs PKCE login by default and stores api key without exposing it in output', async () => {
    const runPkceLogin = vi.fn().mockResolvedValue({
      apiKey: 'sk_live_full_secret_key',
      prefix: 'sk_live_fu',
    });
    const claimAnonDecks = vi.fn().mockResolvedValue({ claimed: [], failed: [] });

    await expect(runLogin({ json: true }, { runPkceLogin, claimAnonDecks })).rejects.toThrow(
      'exit',
    );
    expect(exitCode).toBe(0);

    const config = await loadConfig();
    expect(config.api_key).toBe('sk_live_full_secret_key');

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.data).toEqual({
      logged_in: true,
      prefix: 'sk_live_fu',
      claimed: [],
      failed: [],
    });
    expect(JSON.stringify(parsed)).not.toContain('sk_live_full_secret_key');
    expect(claimAnonDecks).toHaveBeenCalledWith('sk_live_full_secret_key');
  });

  it('auto-claims anon decks after PKCE login', async () => {
    const runPkceLogin = vi.fn().mockResolvedValue({
      apiKey: 'sk_live_full_secret_key',
      prefix: 'sk_live_fu',
    });
    const claimAnonDecks = vi.fn().mockResolvedValue({
      claimed: ['deck11111111111111111111'],
      failed: [],
    });

    await expect(runLogin({ json: true }, { runPkceLogin, claimAnonDecks })).rejects.toThrow(
      'exit',
    );

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.data.claimed).toEqual(['deck11111111111111111111']);
  });

  it('skips auto-claim when --no-claim is set', async () => {
    const runPkceLogin = vi.fn().mockResolvedValue({
      apiKey: 'sk_live_full_secret_key',
      prefix: 'sk_live_fu',
    });
    const claimAnonDecks = vi.fn();

    await expect(
      runLogin({ json: true, noClaim: true }, { runPkceLogin, claimAnonDecks }),
    ).rejects.toThrow('exit');

    expect(claimAnonDecks).not.toHaveBeenCalled();
  });

  it('surfaces ApiError from PKCE exchange', async () => {
    const runPkceLogin = vi
      .fn()
      .mockRejectedValue(new ApiError('AUTH_INVALID', 'Invalid authorization code'));

    await expect(runLogin({ json: true }, { runPkceLogin })).rejects.toThrow('exit');
    expect(exitCode).toBe(1);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.error.code).toBe('AUTH_INVALID');
  });

  it('prints human success message with prefix only on TTY', async () => {
    Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });

    const runPkceLogin = vi.fn().mockResolvedValue({
      apiKey: 'sk_live_full_secret_key',
      prefix: 'sk_live_fu',
    });

    await expect(runLogin({}, { runPkceLogin })).rejects.toThrow('exit');
    expect(exitCode).toBe(0);

    const output = stdout.join('');
    expect(output).not.toContain('sk_live_full_secret_key');
  });
});
