import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { findAnonDeck, loadConfig } from '../config.js';
import { exitError, exitOk } from '../output.js';

const execFileAsync = promisify(execFile);

export interface OpenOptions {
  json?: boolean;
}

export interface OpenDeps {
  openUrl?: (url: string) => Promise<void>;
}

async function defaultOpenUrl(url: string): Promise<void> {
  switch (process.platform) {
    case 'darwin':
      await execFileAsync('open', [url]);
      return;
    case 'win32':
      await execFileAsync('cmd', ['/c', 'start', '', url]);
      return;
    default:
      await execFileAsync('xdg-open', [url]);
  }
}

export async function runOpen(
  deckId: string,
  options: OpenOptions,
  deps: OpenDeps = {},
): Promise<never> {
  const config = await loadConfig();
  const deck = findAnonDeck(config, deckId);

  if (!deck) {
    exitError(
      {
        code: 'NOT_FOUND',
        message: `Deck \`${deckId}\` not found in local config`,
      },
      { json: options.json },
    );
  }

  const openUrl = deps.openUrl ?? defaultOpenUrl;

  try {
    await openUrl(deck.url);
  } catch (err) {
    exitError(
      {
        code: 'OPEN_FAILED',
        message: err instanceof Error ? err.message : 'Failed to open URL in browser',
      },
      { json: options.json },
    );
  }

  exitOk({ url: deck.url, deck_id: deckId }, { json: options.json });
}
