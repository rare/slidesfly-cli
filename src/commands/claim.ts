import { type ApiClient, ApiError } from '../api.js';
import { ClaimDeckNotFoundError, claimAnonDecksFromConfig } from '../claim-anon.js';
import { loadConfig } from '../config.js';
import { exitError, exitOk } from '../output.js';

export interface ClaimOptions {
  json?: boolean;
}

export interface ClaimDeps {
  api?: ApiClient;
}

export async function runClaim(
  deckId: string | undefined,
  options: ClaimOptions,
  deps: ClaimDeps = {},
): Promise<never> {
  const config = await loadConfig();

  if (!config.api_key) {
    exitError(
      {
        code: 'AUTH_REQUIRED',
        message: 'API key required to claim decks',
        hint: 'Run `slidesfly login` or `slidesfly login --api-key YOUR_KEY`',
      },
      { json: options.json },
    );
  }

  try {
    const result = await claimAnonDecksFromConfig(config.api_key, deckId, deps);
    exitOk({ claimed: result.claimed, failed: result.failed }, { json: options.json });
  } catch (err) {
    if (err instanceof ClaimDeckNotFoundError) {
      exitError(
        {
          code: 'NOT_FOUND',
          message: err.message,
        },
        { json: options.json },
      );
    }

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
