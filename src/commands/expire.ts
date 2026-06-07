import { type ApiClient, ApiError, createApiClient } from '../api.js';
import { loadConfig } from '../config.js';
import { exitError, exitOk } from '../output.js';

export interface ExpireOptions {
  json?: boolean;
}

export interface ExpireDeps {
  api?: ApiClient;
  now?: () => number;
}

const CLEAR_VALUES = new Set(['off', 'none', 'clear', 'never']);
const DURATION_RE = /^(\d+)\s*(s|m|h|d|w)$/i;

const UNIT_MS: Record<string, number> = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
  w: 7 * 24 * 60 * 60 * 1000,
};

/**
 * Resolve a user-supplied expiry argument to an ISO timestamp, `null` (clear),
 * or `undefined` (invalid). Accepts durations (`7d`, `24h`, `30m`, `90s`, `2w`),
 * absolute ISO-8601, or off/none/clear/never.
 */
export function resolveExpiry(value: string, now: number): string | null | undefined {
  const trimmed = value.trim();
  if (CLEAR_VALUES.has(trimmed.toLowerCase())) {
    return null;
  }

  const match = trimmed.match(DURATION_RE);
  if (match?.[1] && match[2]) {
    const amount = Number(match[1]);
    const unit = match[2].toLowerCase();
    const unitMs = UNIT_MS[unit];
    if (amount <= 0 || unitMs === undefined) return undefined;
    return new Date(now + amount * unitMs).toISOString();
  }

  const ts = new Date(trimmed);
  if (Number.isNaN(ts.getTime())) {
    return undefined;
  }
  if (ts.getTime() <= now) {
    return undefined;
  }
  return ts.toISOString();
}

export async function runExpire(
  deckId: string,
  when: string,
  options: ExpireOptions,
  deps: ExpireDeps = {},
): Promise<never> {
  const now = (deps.now ?? Date.now)();
  const expiresAt = resolveExpiry(when, now);
  if (expiresAt === undefined) {
    exitError(
      {
        code: 'INVALID_ARGUMENT',
        message: `Invalid expiry \`${when}\`. Use a duration (7d, 24h, 30m), an ISO-8601 timestamp, or off.`,
      },
      { json: options.json },
    );
  }

  const config = await loadConfig();
  if (!config.api_key) {
    exitError(
      {
        code: 'AUTH_REQUIRED',
        message: 'API key required to set deck expiry',
        hint: 'Run `slidesfly login` or `slidesfly login --api-key YOUR_KEY`',
      },
      { json: options.json },
    );
  }

  const api = deps.api ?? createApiClient();
  try {
    const result = await api.setExpiryOwned(deckId, expiresAt, config.api_key);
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
