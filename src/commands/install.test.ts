import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runInstall } from './install.js';

describe('runInstall', () => {
  let tempHome: string;
  let stdout: string[];
  const originalWrite = process.stdout.write;
  const originalIsTTY = process.stdout.isTTY;
  const originalHome = process.env.HOME;
  let exitCode: number | undefined;

  beforeEach(async () => {
    tempHome = await mkdtemp(join(tmpdir(), 'slidesfly-install-cmd-'));
    process.env.HOME = tempHome;
    await mkdir(join(tempHome, '.claude', 'skills'), { recursive: true });
    await mkdir(join(tempHome, '.cursor', 'rules'), { recursive: true });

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
    vi.restoreAllMocks();
    await rm(tempHome, { recursive: true, force: true });
  });

  it('returns installed paths as JSON', async () => {
    await expect(runInstall({ json: true, target: 'claude-code', home: tempHome })).rejects.toThrow(
      'exit',
    );
    expect(exitCode).toBe(0);

    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.ok).toBe(true);
    expect(parsed.data.installed).toHaveLength(1);
    expect(parsed.data.installed[0]).toContain('SKILL.md');

    const content = await readFile(parsed.data.installed[0], 'utf8');
    expect(content).toContain('name: slidesfly');
  });
});
