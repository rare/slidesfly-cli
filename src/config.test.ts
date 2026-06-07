import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  type AnonDeckEntry,
  type SlideflyConfig,
  addAnonDeck,
  clearApiKey,
  findAnonDeck,
  getConfigPath,
  loadConfig,
  removeAnonDeck,
  saveConfig,
  setApiKey,
} from './config.js';

const sampleEntry: AnonDeckEntry = {
  deck_id: 'deck12345678901234567890',
  claim_token: 'secret-token',
  title: 'My Deck',
  url: 'https://slidesfly.xyz/d/deck12345678901234567890',
  created_at: '2026-05-25T12:00:00.000Z',
};

describe('getConfigPath', () => {
  const originalEnv = process.env.SLIDEFLY_CONFIG_PATH;

  afterEach(() => {
    if (originalEnv === undefined) {
      // biome-ignore lint/performance/noDelete: must truly unset; `= undefined` coerces to string "undefined"
      delete process.env.SLIDEFLY_CONFIG_PATH;
    } else {
      process.env.SLIDEFLY_CONFIG_PATH = originalEnv;
    }
  });

  it('returns SLIDEFLY_CONFIG_PATH when set', () => {
    process.env.SLIDEFLY_CONFIG_PATH = '/tmp/test-config.json';
    expect(getConfigPath()).toBe('/tmp/test-config.json');
  });

  it('defaults to ~/.slidefly/config.json when env unset', () => {
    // biome-ignore lint/performance/noDelete: must truly unset; `= undefined` coerces to string "undefined"
    delete process.env.SLIDEFLY_CONFIG_PATH;
    expect(getConfigPath()).toMatch(/\.slidefly[/\\]config\.json$/);
  });
});

describe('loadConfig / saveConfig', () => {
  let tempDir: string;
  let configPath: string;
  const originalEnv = process.env.SLIDEFLY_CONFIG_PATH;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'slidefly-config-'));
    configPath = join(tempDir, 'config.json');
    process.env.SLIDEFLY_CONFIG_PATH = configPath;
  });

  afterEach(async () => {
    if (originalEnv === undefined) {
      // biome-ignore lint/performance/noDelete: must truly unset; `= undefined` coerces to string "undefined"
      delete process.env.SLIDEFLY_CONFIG_PATH;
    } else {
      process.env.SLIDEFLY_CONFIG_PATH = originalEnv;
    }
    await rm(tempDir, { recursive: true, force: true });
  });

  it('returns empty anon_decks when config file is missing', async () => {
    const config = await loadConfig();
    expect(config).toEqual({ anon_decks: [] });
  });

  it('throws on invalid JSON', async () => {
    await writeFile(configPath, '{ not json', 'utf8');
    await expect(loadConfig()).rejects.toThrow();
  });

  it('persists config and sets mode 0o600', async () => {
    const config: SlideflyConfig = {
      api_key: 'sk_test',
      anon_decks: [sampleEntry],
    };
    await saveConfig(config);

    const fileStat = await stat(configPath);
    expect(fileStat.mode & 0o777).toBe(0o600);

    const raw = await readFile(configPath, 'utf8');
    expect(JSON.parse(raw)).toEqual(config);

    const loaded = await loadConfig();
    expect(loaded).toEqual(config);
  });
});

describe('anon deck helpers', () => {
  let tempDir: string;
  let configPath: string;
  const originalEnv = process.env.SLIDEFLY_CONFIG_PATH;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'slidefly-config-'));
    configPath = join(tempDir, 'config.json');
    process.env.SLIDEFLY_CONFIG_PATH = configPath;
  });

  afterEach(async () => {
    if (originalEnv === undefined) {
      // biome-ignore lint/performance/noDelete: must truly unset; `= undefined` coerces to string "undefined"
      delete process.env.SLIDEFLY_CONFIG_PATH;
    } else {
      process.env.SLIDEFLY_CONFIG_PATH = originalEnv;
    }
    await rm(tempDir, { recursive: true, force: true });
  });

  it('addAnonDeck appends entry to config', async () => {
    await addAnonDeck(sampleEntry);
    const config = await loadConfig();
    expect(config.anon_decks).toEqual([sampleEntry]);
  });

  it('removeAnonDeck removes by deck_id', async () => {
    await addAnonDeck(sampleEntry);
    const removed = await removeAnonDeck(sampleEntry.deck_id);
    expect(removed).toBe(true);

    const config = await loadConfig();
    expect(config.anon_decks).toEqual([]);
  });

  it('removeAnonDeck returns false when deck not found', async () => {
    const removed = await removeAnonDeck('missing');
    expect(removed).toBe(false);
  });

  it('findAnonDeck returns matching entry', () => {
    const config: SlideflyConfig = { anon_decks: [sampleEntry] };
    expect(findAnonDeck(config, sampleEntry.deck_id)).toEqual(sampleEntry);
    expect(findAnonDeck(config, 'missing')).toBeUndefined();
  });
});

describe('api key helpers', () => {
  let tempDir: string;
  let configPath: string;
  const originalEnv = process.env.SLIDEFLY_CONFIG_PATH;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'slidefly-config-'));
    configPath = join(tempDir, 'config.json');
    process.env.SLIDEFLY_CONFIG_PATH = configPath;
  });

  afterEach(async () => {
    if (originalEnv === undefined) {
      // biome-ignore lint/performance/noDelete: must truly unset; `= undefined` coerces to string "undefined"
      delete process.env.SLIDEFLY_CONFIG_PATH;
    } else {
      process.env.SLIDEFLY_CONFIG_PATH = originalEnv;
    }
    await rm(tempDir, { recursive: true, force: true });
  });

  it('setApiKey stores key in config', async () => {
    await setApiKey('sk_test_key');
    const config = await loadConfig();
    expect(config.api_key).toBe('sk_test_key');
  });

  it('clearApiKey removes key from config', async () => {
    await setApiKey('sk_test_key');
    await clearApiKey();
    const config = await loadConfig();
    expect(config.api_key).toBeUndefined();
  });
});
