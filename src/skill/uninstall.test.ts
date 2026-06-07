import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig, saveConfig } from '../config.js';
import { installSkill } from './install.js';
import { uninstallSkill } from './uninstall.js';

describe('uninstallSkill', () => {
  let tempHome: string;
  let tempCwd: string;
  let configPath: string;
  const originalHome = process.env.HOME;
  const originalConfigEnv = process.env.SLIDEFLY_CONFIG_PATH;

  beforeEach(async () => {
    tempHome = await mkdtemp(join(tmpdir(), 'slidefly-uninstall-home-'));
    tempCwd = await mkdtemp(join(tmpdir(), 'slidefly-uninstall-cwd-'));
    configPath = join(tempHome, '.slidefly', 'config.json');
    process.env.HOME = tempHome;
    process.env.SLIDEFLY_CONFIG_PATH = configPath;

    await mkdir(join(tempHome, '.claude', 'skills'), { recursive: true });
    await mkdir(join(tempHome, '.cursor', 'rules'), { recursive: true });
    await installSkill({ target: 'all', home: tempHome, force: true });
    await installSkill({
      target: 'cursor',
      scope: 'project',
      home: tempHome,
      cwd: tempCwd,
      force: true,
    });

    await saveConfig({
      api_key: 'secret-key',
      anon_decks: [
        {
          deck_id: 'deck12345678901234567890',
          claim_token: 'token',
          title: 'Demo',
          url: 'https://slidesfly.xyz/d/deck12345678901234567890',
          created_at: '2026-05-25T00:00:00.000Z',
        },
      ],
    });
  });

  afterEach(async () => {
    process.env.HOME = originalHome;
    if (originalConfigEnv === undefined) {
      process.env.SLIDEFLY_CONFIG_PATH = undefined;
    } else {
      process.env.SLIDEFLY_CONFIG_PATH = originalConfigEnv;
    }
    await rm(tempHome, { recursive: true, force: true });
    await rm(tempCwd, { recursive: true, force: true });
  });

  it('removes installed skill files but keeps config.json', async () => {
    const result = await uninstallSkill({ home: tempHome, cwd: tempCwd });

    expect(result.removed).toEqual(
      expect.arrayContaining([
        join(tempHome, '.claude', 'skills', 'slidefly', 'SKILL.md'),
        join(tempHome, '.cursor', 'rules', 'slidefly.mdc'),
        join(tempCwd, '.cursor', 'rules', 'slidefly.mdc'),
      ]),
    );

    const config = await loadConfig();
    expect(config.api_key).toBe('secret-key');
    expect(config.anon_decks).toHaveLength(1);
  });

  it('is safe to run when files are already missing', async () => {
    await uninstallSkill({ home: tempHome, cwd: tempCwd });
    const second = await uninstallSkill({ home: tempHome, cwd: tempCwd });
    expect(second.removed).toEqual([]);
  });
});
