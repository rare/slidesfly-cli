import type { CliWarning } from './output.js';

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details?: unknown,
    readonly hint?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiClientOptions {
  baseUrl?: string;
  apiKey?: string;
}

export interface PublishAnonymousResult {
  deck_id: string;
  version_id: string;
  url: string;
  claim_token: string;
  title: string;
  visibility: string;
  size_bytes: number;
  format: 'single_file';
  anonymous: true;
  warnings?: CliWarning[];
}

export interface PublishOwnedResult {
  deck_id: string;
  version_id: string;
  url: string;
  title: string;
  visibility: string;
  size_bytes: number;
  format: 'single_file' | 'multi_file';
  file_count?: number;
  anonymous: false;
  warnings?: CliWarning[];
}

export interface UpdateOwnedResult {
  deck_id: string;
  version_id: string;
  version: number;
  size_bytes: number;
  sha256: string;
  title: string;
}

interface ApiSuccess<T> {
  ok: true;
  data: T;
  warnings?: CliWarning[];
}

interface ApiFailure {
  ok: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    hint?: string;
    trace_id?: string;
  };
}

type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

function getDefaultBaseUrl(): string {
  return process.env.SLIDESFLY_API_URL ?? 'https://slidesfly.com';
}

async function parseApiResponse<T>(response: Response): Promise<T> {
  let body: ApiResponse<T>;
  try {
    body = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new ApiError('NETWORK_ERROR', `Invalid JSON response (${response.status})`);
  }

  if (!body.ok) {
    throw new ApiError(body.error.code, body.error.message, body.error.details, body.error.hint);
  }

  return body.data;
}

async function parseApiResponseWithWarnings<T>(
  response: Response,
): Promise<{ data: T; warnings?: CliWarning[] }> {
  let body: ApiResponse<T>;
  try {
    body = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new ApiError('NETWORK_ERROR', `Invalid JSON response (${response.status})`);
  }

  if (!body.ok) {
    throw new ApiError(body.error.code, body.error.message, body.error.details, body.error.hint);
  }

  return { data: body.data, warnings: body.warnings };
}

export interface ApiClient {
  publishAnonymous(params: {
    filePath: string;
    fileBuffer: Buffer;
    filename: string;
    title?: string;
  }): Promise<PublishAnonymousResult>;
  deleteAnon(deckId: string, token: string): Promise<void>;
  updateAnon(
    deckId: string,
    token: string,
    fileBuffer: Buffer,
    filename: string,
  ): Promise<{ version: number }>;
  visibilityAnon(deckId: string, token: string, visibility: string): Promise<never>;
  claimBatch(
    items: Array<{ deck_id: string; claim_token: string }>,
    apiKey: string,
  ): Promise<{ claimed: string[]; failed: Array<{ deck_id: string; reason: string }> }>;
  exchangeCliAuth(code: string, codeVerifier: string): Promise<{ apiKey: string; prefix: string }>;
  registerDeviceAuth(
    state: string,
    codeChallenge: string,
    codeChallengeMethod?: 'S256',
  ): Promise<{ registered: boolean }>;
  exchangeDeviceCode(
    userCode: string,
    state: string,
    codeVerifier: string,
  ): Promise<{ apiKey: string; prefix: string }>;
  publishOwned(
    params: {
      fileBuffer: Buffer;
      filename: string;
      title?: string;
      visibility?: string;
    },
    apiKey: string,
  ): Promise<PublishOwnedResult>;
  updateOwned(
    deckId: string,
    fileBuffer: Buffer,
    filename: string,
    apiKey: string,
  ): Promise<UpdateOwnedResult>;
  deleteOwned(deckId: string, apiKey: string): Promise<void>;
  setVisibilityOwned(
    deckId: string,
    visibility: string,
    apiKey: string,
  ): Promise<{ deck_id: string; visibility: string }>;
  setExpiryOwned(
    deckId: string,
    expiresAt: string | null,
    apiKey: string,
  ): Promise<{ deck_id: string; expires_at: string | null }>;
  setPasswordOwned(
    deckId: string,
    password: string | null,
    apiKey: string,
  ): Promise<{ deck_id: string; protected: boolean }>;
  setAllowlistOwned(
    deckId: string,
    emails: string[] | null,
    apiKey: string,
  ): Promise<{ deck_id: string; count: number }>;
}

export function createApiClient(opts?: ApiClientOptions): ApiClient {
  const baseUrl = (opts?.baseUrl ?? getDefaultBaseUrl()).replace(/\/$/, '');

  return {
    async publishAnonymous({ fileBuffer, filename, title }) {
      const form = new FormData();
      form.append('file', new Blob([fileBuffer]), filename);
      if (title !== undefined) {
        form.append('title', title);
      }

      const response = await fetch(`${baseUrl}/api/decks/anonymous`, {
        method: 'POST',
        body: form,
      });

      const { data, warnings } =
        await parseApiResponseWithWarnings<PublishAnonymousResult>(response);
      return { ...data, warnings };
    },

    async deleteAnon(deckId, token) {
      const response = await fetch(
        `${baseUrl}/api/anon/${encodeURIComponent(deckId)}/delete?token=${encodeURIComponent(token)}`,
        { method: 'POST' },
      );
      await parseApiResponse<{ deleted: boolean }>(response);
    },

    async updateAnon(deckId, token, fileBuffer, filename) {
      const form = new FormData();
      form.append('file', new Blob([fileBuffer]), filename);

      const response = await fetch(
        `${baseUrl}/api/anon/${encodeURIComponent(deckId)}/update?token=${encodeURIComponent(token)}`,
        { method: 'POST', body: form },
      );

      const data = await parseApiResponse<{
        deck_id: string;
        version_id: string;
        version: number;
        size_bytes: number;
        sha256: string;
        title: string;
      }>(response);

      return { version: data.version };
    },

    async visibilityAnon(deckId, token, visibility) {
      const response = await fetch(
        `${baseUrl}/api/anon/${encodeURIComponent(deckId)}/visibility?token=${encodeURIComponent(token)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ visibility }),
        },
      );

      await parseApiResponse<never>(response);
      throw new ApiError('UNEXPECTED', 'visibilityAnon should always fail for anonymous decks');
    },

    async claimBatch(items, apiKey) {
      const response = await fetch(`${baseUrl}/api/claim`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(items),
      });

      return parseApiResponse<{
        claimed: string[];
        failed: Array<{ deck_id: string; reason: string }>;
      }>(response);
    },

    async exchangeCliAuth(code, codeVerifier) {
      const response = await fetch(`${baseUrl}/api/cli/auth/exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, code_verifier: codeVerifier }),
      });

      const data = await parseApiResponse<{ api_key: string; prefix: string }>(response);
      return { apiKey: data.api_key, prefix: data.prefix };
    },

    async registerDeviceAuth(state, codeChallenge, codeChallengeMethod = 'S256') {
      const response = await fetch(`${baseUrl}/api/cli/auth/device/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          state,
          code_challenge: codeChallenge,
          code_challenge_method: codeChallengeMethod,
        }),
      });

      await parseApiResponse<{ registered: boolean; code: string }>(response);
      return { registered: true };
    },

    async exchangeDeviceCode(userCode, state, codeVerifier) {
      const response = await fetch(`${baseUrl}/api/cli/auth/exchange-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_code: userCode,
          state,
          code_verifier: codeVerifier,
        }),
      });

      const data = await parseApiResponse<{ api_key: string; prefix: string }>(response);
      return { apiKey: data.api_key, prefix: data.prefix };
    },

    async publishOwned({ fileBuffer, filename, title, visibility }, apiKey) {
      const form = new FormData();
      form.append('file', new Blob([fileBuffer]), filename);
      if (title !== undefined) {
        form.append('title', title);
      }
      if (visibility !== undefined) {
        form.append('visibility', visibility);
      }

      const response = await fetch(`${baseUrl}/api/decks`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
      });

      const { data, warnings } = await parseApiResponseWithWarnings<PublishOwnedResult>(response);
      return { ...data, warnings };
    },

    async updateOwned(deckId, fileBuffer, filename, apiKey) {
      const form = new FormData();
      form.append('file', new Blob([fileBuffer]), filename);

      const response = await fetch(`${baseUrl}/api/decks/${encodeURIComponent(deckId)}/update`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
      });

      return parseApiResponse<UpdateOwnedResult>(response);
    },

    async deleteOwned(deckId, apiKey) {
      const response = await fetch(`${baseUrl}/api/decks/${encodeURIComponent(deckId)}/delete`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      await parseApiResponse<{ deleted: boolean }>(response);
    },

    async setVisibilityOwned(deckId, visibility, apiKey) {
      const response = await fetch(
        `${baseUrl}/api/decks/${encodeURIComponent(deckId)}/visibility`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ visibility }),
        },
      );

      return parseApiResponse<{ deck_id: string; visibility: string }>(response);
    },

    async setExpiryOwned(deckId, expiresAt, apiKey) {
      const response = await fetch(`${baseUrl}/api/decks/${encodeURIComponent(deckId)}/expiry`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ expires_at: expiresAt }),
      });

      return parseApiResponse<{ deck_id: string; expires_at: string | null }>(response);
    },

    async setPasswordOwned(deckId, password, apiKey) {
      const response = await fetch(`${baseUrl}/api/decks/${encodeURIComponent(deckId)}/password`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password }),
      });

      return parseApiResponse<{ deck_id: string; protected: boolean }>(response);
    },

    async setAllowlistOwned(deckId, emails, apiKey) {
      const response = await fetch(
        `${baseUrl}/api/decks/${encodeURIComponent(deckId)}/email-allowlist`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ emails }),
        },
      );

      return parseApiResponse<{ deck_id: string; count: number }>(response);
    },
  };
}
