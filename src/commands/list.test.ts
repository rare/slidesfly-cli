import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AnonDeckEntry, addAnonDeck, setApiKey } from '../config.js';
import { runList } from './list.js';

const sampleEntry: AnonDeckEntry = {
  deck_id: 'deck12345678901234567890',
  claim_token: 'secret-token',
  title: 'My Deck',
  url: 'https://slidesfly.xyz/d/deck12345678901234567890',
  created_at: '2026-05-25T12:00:00.000Z',
};

describe.sequential('runList', () => {
  let tempDir: string;
  let configPath: string;
  const originalConfigEnv = process.env.SLIDESFLY_CONFIG_PATH;
  let stdout: string[];
  const originalWrite = process.stdout.write;
  const originalIsTTY = process.stdout.isTTY;
  let exitCode: number | undefined;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'slidesfly-list-'));
    configPath = join(tempDir, 'config.json');
    vi.stubEnv('SLIDESFLY_CONFIG_PATH', configPath);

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

  it('returns empty decks from config in json mode', async () => {
    await expect(runList({ json: true })).rejects.toThrow('exit');
    expect(exitCode).toBe(0);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.ok).toBe(true);
    expect(parsed.data.decks).toEqual([]);
  });

  it('returns anon_decks from config without server call', async () => {
    await addAnonDeck(sampleEntry);

    await expect(runList({ json: true })).rejects.toThrow('exit');
    expect(exitCode).toBe(0);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.data.decks).toEqual([sampleEntry]);
  });

  it('prints human table on TTY', async () => {
    Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });
    await addAnonDeck(sampleEntry);

    await expect(runList({})).rejects.toThrow('exit');
    expect(exitCode).toBe(0);

    const output = stdout.join('');
    expect(output).toContain(sampleEntry.deck_id);
    expect(output).toContain(sampleEntry.title);
    expect(output).toContain(sampleEntry.url);
  });
});
