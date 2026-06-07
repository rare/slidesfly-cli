import { type ApiClient, ApiError, createApiClient } from '../api.js';
import { findAnonDeck, loadConfig, removeAnonDeck } from '../config.js';
import { exitError, exitOk } from '../output.js';

export interface DeleteOptions {
  json?: boolean;
}

export interface DeleteDeps {
  api?: ApiClient;
}

export async function runDelete(
  deckId: string,
  options: DeleteOptions,
  deps: DeleteDeps = {},
): Promise<never> {
  const config = await loadConfig();
  const deck = findAnonDeck(config, deckId);
  const api = deps.api ?? createApiClient();

  if (deck) {
    try {
      await api.deleteAnon(deck.deck_id, deck.claim_token);
      await removeAnonDeck(deck.deck_id);
      exitOk({ deleted: true, deck_id: deckId }, { json: options.json });
    } catch (err) {
      if (err instanceof ApiError) {
        exitError(
          {
            code: err.code,
            message: err.message,
            details: err.details,
            hint: err.hint,
          },
          { json: options.json },
        );
      }
      throw err;
    }
  }

  if (!config.api_key) {
    exitError(
      {
        code: 'AUTH_REQUIRED',
        message: 'API key required to delete owned deck',
        hint: 'Run `slidesfly login` or `slidesfly login --api-key YOUR_KEY`',
      },
      { json: options.json },
    );
  }

  try {
    await api.deleteOwned(deckId, config.api_key);
    exitOk({ deleted: true, deck_id: deckId }, { json: options.json });
  } catch (err) {
    if (err instanceof ApiError) {
      exitError(
        {
          code: err.code,
          message: err.message,
          details: err.details,
          hint: err.hint,
        },
        { json: options.json },
      );
    }
    throw err;
  }
}
