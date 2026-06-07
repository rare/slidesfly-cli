import { type ApiClient, ApiError, createApiClient } from '../api.js';
import { loadConfig } from '../config.js';
import { exitError, exitOk } from '../output.js';

export interface PasswordOptions {
  json?: boolean;
}

export interface PasswordDeps {
  api?: ApiClient;
}

const CLEAR_VALUES = new Set(['off', 'none', 'clear', 'remove']);

/** Resolve the CLI argument to a password string, or null to clear protection. */
export function resolvePassword(value: string): string | null {
  if (CLEAR_VALUES.has(value.toLowerCase())) {
    return null;
  }
  return value;
}

export async function runPassword(
  deckId: string,
  value: string,
  options: PasswordOptions,
  deps: PasswordDeps = {},
): Promise<never> {
  const password = resolvePassword(value);

  const config = await loadConfig();
  if (!config.api_key) {
    exitError(
      {
        code: 'AUTH_REQUIRED',
        message: 'API key required to set a deck password',
        hint: 'Run `slidesfly login` or `slidesfly login --api-key YOUR_KEY`',
      },
      { json: options.json },
    );
  }

  const api = deps.api ?? createApiClient();
  try {
    const result = await api.setPasswordOwned(deckId, password, config.api_key);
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
