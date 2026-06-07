import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveConfig } from '../config.js';
import { installSkill } from '../skill/install.js';
import { runUninstall } from './uninstall.js';

describe('runUninstall', () => {
  let tempHome: string;
  let stdout: string[];
  const originalWrite = process.stdout.write;
  const originalIsTTY = process.stdout.isTTY;
  const originalHome = process.env.HOME;
  const originalConfigEnv = process.env.SLIDESFLY_CONFIG_PATH;
  let exitCode: number | undefined;

  beforeEach(async () => {
    tempHome = await mkdtemp(join(tmpdir(), 'slidesfly-uninstall-cmd-'));
    process.env.HOME = tempHome;
    process.env.SLIDESFLY_CONFIG_PATH = join(tempHome, '.slidesfly', 'config.json');
    await mkdir(join(tempHome, '.claude', 'skills'), { recursive: true });
    await mkdir(join(tempHome, '.cursor', 'rules'), { recursive: true });
    await installSkill({ target: 'all', home: tempHome, force: true });
    await saveConfig({ anon_decks: [] });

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
    process.env.HOME = originalHome;
    if (originalConfigEnv === undefined) {
      process.env.SLIDESFLY_CONFIG_PATH = undefined;
    } else {
      process.env.SLIDESFLY_CONFIG_PATH = originalConfigEnv;
    }
    vi.restoreAllMocks();
    await rm(tempHome, { recursive: true, force: true });
  });

  it('returns removed paths as JSON', async () => {
    await expect(runUninstall({ json: true, home: tempHome })).rejects.toThrow('exit');
    expect(exitCode).toBe(0);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.ok).toBe(true);
    expect(parsed.data.removed.length).toBeGreaterThan(0);

    await expect(readFile(join(tempHome, '.slidesfly', 'config.json'), 'utf8')).resolves.toContain(
      'anon_decks',
    );
  });
});
