import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AnonDeckEntry, addAnonDeck } from '../config.js';
import { runOpen } from './open.js';

const sampleEntry: AnonDeckEntry = {
  deck_id: 'deck12345678901234567890',
  claim_token: 'secret-token',
  title: 'My Deck',
  url: 'https://slidesfly.xyz/d/deck12345678901234567890',
  created_at: '2026-05-25T12:00:00.000Z',
};

describe.sequential('runOpen', () => {
  let tempDir: string;
  let configPath: string;
  let stdout: string[];
  const originalWrite = process.stdout.write;
  const originalIsTTY = process.stdout.isTTY;
  let exitCode: number | undefined;
  let openedUrl: string | undefined;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'slidesfly-open-'));
    configPath = join(tempDir, 'config.json');
    vi.stubEnv('SLIDESFLY_CONFIG_PATH', configPath);
    await writeFile(configPath, '{"anon_decks":[]}\n', 'utf8');

    openedUrl = undefined;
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

  it('errors when deck is not in local config', async () => {
    await expect(
      runOpen('missing', { json: true }, { openUrl: async () => undefined }),
    ).rejects.toThrow('exit');
    expect(exitCode).toBe(1);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.error.code).toBe('NOT_FOUND');
  });

  it('opens deck url from config', async () => {
    await addAnonDeck(sampleEntry);
    const openUrl = vi.fn(async (url: string) => {
      openedUrl = url;
    });

    await expect(runOpen(sampleEntry.deck_id, { json: true }, { openUrl })).rejects.toThrow('exit');
    expect(exitCode).toBe(0);
    expect(openUrl).toHaveBeenCalledWith(sampleEntry.url);
    expect(openedUrl).toBe(sampleEntry.url);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.data.url).toBe(sampleEntry.url);
  });
});
