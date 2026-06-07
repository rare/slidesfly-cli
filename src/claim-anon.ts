import { type ApiClient, createApiClient } from './api.js';
import { type AnonDeckEntry, findAnonDeck, loadConfig, removeAnonDeck } from './config.js';

export interface ClaimBatchDeps {
  api?: ApiClient;
}

export async function claimAnonDecksFromConfig(
  apiKey: string,
  deckId?: string,
  deps: ClaimBatchDeps = {},
): Promise<{ claimed: string[]; failed: Array<{ deck_id: string; reason: string }> }> {
  const config = await loadConfig();

  let items: Array<{ deck_id: string; claim_token: string }>;

  if (deckId) {
    const deck = findAnonDeck(config, deckId);
    if (!deck) {
      throw new ClaimDeckNotFoundError(deckId);
    }
    items = [{ deck_id: deck.deck_id, claim_token: deck.claim_token }];
  } else {
    items = config.anon_decks.map((deck: AnonDeckEntry) => ({
      deck_id: deck.deck_id,
      claim_token: deck.claim_token,
    }));
  }

  if (items.length === 0) {
    return { claimed: [], failed: [] };
  }

  const api = deps.api ?? createApiClient();
  const result = await api.claimBatch(items, apiKey);

  for (const id of result.claimed) {
    await removeAnonDeck(id);
  }

  return result;
}

export class ClaimDeckNotFoundError extends Error {
  constructor(readonly deckId: string) {
    super(`Deck \`${deckId}\` not found in local config`);
    this.name = 'ClaimDeckNotFoundError';
  }
}
