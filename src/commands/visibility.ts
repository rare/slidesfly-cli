import { type ApiClient, ApiError, createApiClient } from '../api.js';
import { findAnonDeck, loadConfig } from '../config.js';
import { exitError, exitOk } from '../output.js';

export interface VisibilityOptions {
  json?: boolean;
}

export interface VisibilityDeps {
  api?: ApiClient;
}

const VALID_VISIBILITY = new Set(['public', 'unlisted', 'private']);

export async function runVisibility(
  deckId: string,
  visibility: string,
  options: VisibilityOptions,
  deps: VisibilityDeps = {},
): Promise<never> {
  if (!VALID_VISIBILITY.has(visibility)) {
    exitError(
      {
        code: 'INVALID_ARGUMENT',
        message: `Invalid visibility \`${visibility}\`. Expected public, unlisted, or private.`,
      },
      { json: options.json },
    );
  }

  const config = await loadConfig();
  const deck = findAnonDeck(config, deckId);
  const api = deps.api ?? createApiClient();

  if (deck) {
    try {
      await api.visibilityAnon(deck.deck_id, deck.claim_token, visibility);
      exitError(
        {
          code: 'UNEXPECTED',
          message: 'Visibility change should not succeed for anonymous decks',
        },
        { json: options.json },
      );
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
        message: 'API key required to change owned deck visibility',
        hint: 'Run `slidesfly login` or `slidesfly login --api-key YOUR_KEY`',
      },
      { json: options.json },
    );
  }

  try {
    const result = await api.setVisibilityOwned(deckId, visibility, config.api_key);
    exitOk(result, { json: options.json });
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
