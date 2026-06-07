import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AnonDeckEntry, addAnonDeck, loadConfig, setApiKey } from '../config.js';
import { runLogout } from './logout.js';

describe.sequential('runLogout', () => {
  let tempDir: string;
  let configPath: string;
  let stdout: string[];
  const originalWrite = process.stdout.write;
  const originalIsTTY = process.stdout.isTTY;
  let exitCode: number | undefined;

  const sampleEntry: AnonDeckEntry = {
    deck_id: 'deck12345678901234567890',
    claim_token: 'secret-token',
    title: 'My Deck',
    url: 'https://slidesfly.xyz/d/deck12345678901234567890',
    created_at: '2026-05-25T12:00:00.000Z',
  };

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'slidesfly-logout-'));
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

  it('clears api key but keeps anon_decks', async () => {
    await addAnonDeck(sampleEntry);
    await setApiKey('sk_test_key');

    await expect(runLogout({ json: true })).rejects.toThrow('exit');
    expect(exitCode).toBe(0);

    const config = await loadConfig();
    expect(config.api_key).toBeUndefined();
    expect(config.anon_decks).toEqual([sampleEntry]);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.ok).toBe(true);
    expect(parsed.data.logged_out).toBe(true);
  });
});
