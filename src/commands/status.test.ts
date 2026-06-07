import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AnonDeckEntry, addAnonDeck, getConfigPath, setApiKey } from '../config.js';
import { runStatus } from './status.js';

const sampleEntry: AnonDeckEntry = {
  deck_id: 'deck12345678901234567890',
  claim_token: 'secret-token',
  title: 'My Deck',
  url: 'https://slidesfly.xyz/d/deck12345678901234567890',
  created_at: '2026-05-25T12:00:00.000Z',
};

describe.sequential('runStatus', () => {
  let tempDir: string;
  let configPath: string;
  const originalConfigEnv = process.env.SLIDESFLY_CONFIG_PATH;
  let stdout: string[];
  const originalWrite = process.stdout.write;
  const originalIsTTY = process.stdout.isTTY;
  let exitCode: number | undefined;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'slidesfly-status-'));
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

  it('returns config metadata in json mode', async () => {
    await addAnonDeck(sampleEntry);
    await setApiKey('sk_live_abcdefghijklmnop');

    await expect(runStatus({ json: true })).rejects.toThrow('exit');
    expect(exitCode).toBe(0);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.data.config_path).toBe(getConfigPath());
    expect(parsed.data.has_api_key).toBe(true);
    expect(parsed.data.api_key_prefix).toBe('sk_live_...mnop');
    expect(parsed.data.anon_count).toBe(1);
    expect(parsed.data.skill_latest_version).toBe('0.1.0');
    expect(parsed.data.skill_installed).toEqual([]);
  });

  it('omits api_key_prefix when no key is set', async () => {
    await expect(runStatus({ json: true })).rejects.toThrow('exit');

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.data.has_api_key).toBe(false);
    expect(parsed.data.api_key_prefix).toBeUndefined();
    expect(parsed.data.anon_count).toBe(0);
  });

  it('prints human-readable status on TTY', async () => {
    Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });
    await setApiKey('sk_test_wxyz1234');

    await expect(runStatus({})).rejects.toThrow('exit');

    const output = stdout.join('');
    expect(output).toContain(getConfigPath());
    expect(output).toContain('sk_test_...1234');
    expect(output).toContain('0 anonymous deck');
  });
});
