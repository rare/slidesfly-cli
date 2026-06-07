import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export interface AnonDeckEntry {
  deck_id: string;
  claim_token: string;
  title: string;
  url: string;
  created_at: string;
}

export interface SlidesflyConfig {
  api_key?: string;
  anon_decks: AnonDeckEntry[];
}

const DEFAULT_CONFIG: SlidesflyConfig = { anon_decks: [] };

export function getConfigPath(): string {
  return process.env.SLIDESFLY_CONFIG_PATH ?? join(homedir(), '.slidesfly', 'config.json');
}

export async function loadConfig(): Promise<SlidesflyConfig> {
  const path = getConfigPath();
  try {
    const raw = await readFile(path, 'utf8');
    return JSON.parse(raw) as SlidesflyConfig;
  } catch (err) {
    if (err instanceof Error && 'code' in err && err.code === 'ENOENT') {
      return { ...DEFAULT_CONFIG };
    }
    throw err;
  }
}

export async function saveConfig(config: SlidesflyConfig): Promise<void> {
  const path = getConfigPath();
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  await chmod(path, 0o600);
}

export async function addAnonDeck(entry: AnonDeckEntry): Promise<void> {
  const config = await loadConfig();
  config.anon_decks.push(entry);
  await saveConfig(config);
}

export async function removeAnonDeck(deckId: string): Promise<boolean> {
  const config = await loadConfig();
  const before = config.anon_decks.length;
  config.anon_decks = config.anon_decks.filter((d) => d.deck_id !== deckId);
  if (config.anon_decks.length === before) {
    return false;
  }
  await saveConfig(config);
  return true;
}

export function findAnonDeck(config: SlidesflyConfig, deckId: string): AnonDeckEntry | undefined {
  return config.anon_decks.find((d) => d.deck_id === deckId);
}

export async function setApiKey(key: string): Promise<void> {
  const config = await loadConfig();
  config.api_key = key;
  await saveConfig(config);
}

export async function clearApiKey(): Promise<void> {
  const config = await loadConfig();
  await saveConfig({ anon_decks: config.anon_decks });
}
