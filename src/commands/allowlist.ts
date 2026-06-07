import { type ApiClient, ApiError, createApiClient } from '../api.js';
import { loadConfig } from '../config.js';
import { exitError, exitOk } from '../output.js';

export interface AllowlistOptions {
  json?: boolean;
}

export interface AllowlistDeps {
  api?: ApiClient;
}

const CLEAR_VALUES = new Set(['off', 'none', 'clear', 'remove']);

/** Resolve CLI args to an email list, or null to clear the allowlist. */
export function resolveAllowlist(values: string[]): string[] | null {
  if (values.length === 1 && values[0] && CLEAR_VALUES.has(values[0].toLowerCase())) {
    return null;
  }
  return values;
}

export async function runAllowlist(
  deckId: string,
  values: string[],
  options: AllowlistOptions,
  deps: AllowlistDeps = {},
): Promise<never> {
  const emails = resolveAllowlist(values);

  const config = await loadConfig();
  if (!config.api_key) {
    exitError(
      {
        code: 'AUTH_REQUIRED',
        message: 'API key required to set a deck email allowlist',
        hint: 'Run `slidesfly login` or `slidesfly login --api-key YOUR_KEY`',
      },
      { json: options.json },
    );
  }

  const api = deps.api ?? createApiClient();
  try {
    const result = await api.setAllowlistOwned(deckId, emails, config.api_key);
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
