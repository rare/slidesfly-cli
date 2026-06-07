import { loadConfig } from '../config.js';
import { exitOk } from '../output.js';

export interface ListOptions {
  json?: boolean;
}

export async function runList(options: ListOptions): Promise<never> {
  const config = await loadConfig();

  if (options.json || !process.stdout.isTTY) {
    exitOk({ decks: config.anon_decks }, { json: options.json });
  }

  if (config.anon_decks.length === 0) {
    exitOk({ decks: [] }, { json: false });
  }

  const idWidth = Math.max(2, ...config.anon_decks.map((d) => d.deck_id.length));
  const titleWidth = Math.max(5, ...config.anon_decks.map((d) => d.title.length));

  const header = `${'ID'.padEnd(idWidth)}  ${'TITLE'.padEnd(titleWidth)}  URL`;
  const rows = config.anon_decks.map(
    (deck) => `${deck.deck_id.padEnd(idWidth)}  ${deck.title.padEnd(titleWidth)}  ${deck.url}`,
  );

  process.stdout.write(`${[header, ...rows].join('\n')}\n`);
  process.exit(0);
}
