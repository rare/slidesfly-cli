import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient } from './api.js';

const BASE_URL = 'https://slidesfly.com';

describe('createApiClient', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('publishAnonymous parses success response with claim_token', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            deck_id: 'deck12345678901234567890',
            version_id: 'version-uuid',
            url: 'https://slidesfly.xyz/d/deck12345678901234567890',
            claim_token: 'secret-claim-token',
            title: 'My Deck',
            visibility: 'unlisted',
            size_bytes: 42,
            format: 'single_file',
            anonymous: true,
          },
          warnings: [{ code: 'ANONYMOUS_LOCAL_ONLY', message: 'Login to claim' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = createApiClient({ baseUrl: BASE_URL });
    const result = await client.publishAnonymous({
      filePath: '/tmp/deck.html',
      fileBuffer: Buffer.from('<!DOCTYPE html><html></html>'),
      filename: 'deck.html',
      title: 'My Deck',
    });

    expect(result.deck_id).toBe('deck12345678901234567890');
    expect(result.claim_token).toBe('secret-claim-token');
    expect(result.warnings).toEqual([{ code: 'ANONYMOUS_LOCAL_ONLY', message: 'Login to claim' }]);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE_URL}/api/decks/anonymous`);
    expect(init.method).toBe('POST');
    expect(init.body).toBeInstanceOf(FormData);
  });

  it('throws ApiError on ok:false response', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: false,
          error: {
            code: 'QUOTA_EXCEEDED',
            message: 'Daily anonymous publish limit reached',
          },
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = createApiClient({ baseUrl: BASE_URL });

    await expect(
      client.publishAnonymous({
        filePath: '/tmp/deck.html',
        fileBuffer: Buffer.from('<!DOCTYPE html><html></html>'),
        filename: 'deck.html',
      }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.code).toBe('QUOTA_EXCEEDED');
      expect(apiErr.message).toBe('Daily anonymous publish limit reached');
      return true;
    });
  });

  it('deleteAnon calls delete endpoint with token query param', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ ok: true, data: { deleted: true } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const client = createApiClient({ baseUrl: BASE_URL });
    await client.deleteAnon('deck12345678901234567890', 'secret-token');

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE_URL}/api/anon/deck12345678901234567890/delete?token=secret-token`);
    expect(init.method).toBe('POST');
  });

  it('updateAnon returns version from success response', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            deck_id: 'deck12345678901234567890',
            version_id: 'version-uuid',
            version: 2,
            size_bytes: 100,
            sha256: 'abc',
            title: 'My Deck',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = createApiClient({ baseUrl: BASE_URL });
    const result = await client.updateAnon(
      'deck12345678901234567890',
      'secret-token',
      Buffer.from('<!DOCTYPE html><html></html>'),
      'deck.html',
    );

    expect(result.version).toBe(2);
  });

  it('visibilityAnon throws ApiError ANONYMOUS_LIMITED', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: false,
          error: {
            code: 'ANONYMOUS_LIMITED',
            message: 'Anonymous decks cannot change visibility',
            hint: 'slidesfly login',
          },
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = createApiClient({ baseUrl: BASE_URL });

    await expect(
      client.visibilityAnon('deck12345678901234567890', 'secret-token', 'public'),
    ).rejects.toMatchObject({
      code: 'ANONYMOUS_LIMITED',
      hint: 'slidesfly login',
    });
  });

  it('registerDeviceAuth posts state and challenge to device register endpoint', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            registered: true,
            code: 'internal-code-32chars-long-enough!!',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = createApiClient({ baseUrl: BASE_URL });
    const result = await client.registerDeviceAuth('device-state', 'challenge-xyz');

    expect(result).toEqual({ registered: true });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE_URL}/api/cli/auth/device/register`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({
      state: 'device-state',
      code_challenge: 'challenge-xyz',
      code_challenge_method: 'S256',
    });
  });

  it('exchangeDeviceCode posts user_code, state, and verifier to exchange-code endpoint', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            api_key: 'sk_live_device',
            prefix: 'sk_live_de',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = createApiClient({ baseUrl: BASE_URL });
    const result = await client.exchangeDeviceCode('ABCD1234', 'device-state', 'verifier-xyz');

    expect(result).toEqual({ apiKey: 'sk_live_device', prefix: 'sk_live_de' });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE_URL}/api/cli/auth/exchange-code`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({
      user_code: 'ABCD1234',
      state: 'device-state',
      code_verifier: 'verifier-xyz',
    });
  });

  it('exchangeCliAuth posts code and verifier to exchange endpoint', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            api_key: 'sk_live_secret',
            prefix: 'sk_live_se',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = createApiClient({ baseUrl: BASE_URL });
    const result = await client.exchangeCliAuth('auth-code', 'verifier-xyz');

    expect(result).toEqual({ apiKey: 'sk_live_secret', prefix: 'sk_live_se' });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE_URL}/api/cli/auth/exchange`);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json' });
    expect(JSON.parse(String(init.body))).toEqual({
      code: 'auth-code',
      code_verifier: 'verifier-xyz',
    });
  });

  it('claimBatch sends bearer token and returns claimed/failed', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            claimed: ['deck12345678901234567890'],
            failed: [{ deck_id: 'deck-missing', reason: 'invalid_token' }],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = createApiClient({ baseUrl: BASE_URL });
    const result = await client.claimBatch(
      [{ deck_id: 'deck12345678901234567890', claim_token: 'secret-token' }],
      'sk_test_key',
    );

    expect(result.claimed).toEqual(['deck12345678901234567890']);
    expect(result.failed).toEqual([{ deck_id: 'deck-missing', reason: 'invalid_token' }]);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE_URL}/api/claim`);
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer sk_test_key',
      'Content-Type': 'application/json',
    });
  });

  it('publishOwned posts multipart with bearer token', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            deck_id: 'deck12345678901234567890',
            version_id: 'version-uuid',
            url: 'https://slidesfly.xyz/d/deck12345678901234567890',
            title: 'My Deck',
            visibility: 'public',
            size_bytes: 42,
            format: 'single_file',
            anonymous: false,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = createApiClient({ baseUrl: BASE_URL });
    const result = await client.publishOwned(
      {
        fileBuffer: Buffer.from('<!DOCTYPE html><html></html>'),
        filename: 'deck.html',
        title: 'My Deck',
        visibility: 'public',
      },
      'sk_test_key',
    );

    expect(result.anonymous).toBe(false);
    expect(result.deck_id).toBe('deck12345678901234567890');

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE_URL}/api/decks`);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer sk_test_key' });
    expect(init.body).toBeInstanceOf(FormData);
  });

  it('updateOwned posts file to update endpoint with bearer token', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            deck_id: 'deck12345678901234567890',
            version_id: 'version-uuid',
            version: 2,
            size_bytes: 100,
            sha256: 'abc',
            title: 'My Deck',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = createApiClient({ baseUrl: BASE_URL });
    const result = await client.updateOwned(
      'deck12345678901234567890',
      Buffer.from('<!DOCTYPE html><html></html>'),
      'deck.html',
      'sk_test_key',
    );

    expect(result.version).toBe(2);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE_URL}/api/decks/deck12345678901234567890/update`);
    expect(init.headers).toMatchObject({ Authorization: 'Bearer sk_test_key' });
  });

  it('deleteOwned calls delete endpoint with bearer token', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ ok: true, data: { deleted: true } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const client = createApiClient({ baseUrl: BASE_URL });
    await client.deleteOwned('deck12345678901234567890', 'sk_test_key');

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE_URL}/api/decks/deck12345678901234567890/delete`);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer sk_test_key' });
  });

  it('setVisibilityOwned posts JSON visibility with bearer token', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            deck_id: 'deck12345678901234567890',
            visibility: 'public',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = createApiClient({ baseUrl: BASE_URL });
    const result = await client.setVisibilityOwned(
      'deck12345678901234567890',
      'public',
      'sk_test_key',
    );

    expect(result).toEqual({
      deck_id: 'deck12345678901234567890',
      visibility: 'public',
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE_URL}/api/decks/deck12345678901234567890/visibility`);
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer sk_test_key',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(String(init.body))).toEqual({ visibility: 'public' });
  });

  it('defaults baseUrl to SLIDESFLY_API_URL or https://slidesfly.com', async () => {
    const originalEnv = process.env.SLIDESFLY_API_URL;
    process.env.SLIDESFLY_API_URL = 'http://localhost:3000';

    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ ok: true, data: { deleted: true } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const client = createApiClient();
    await client.deleteAnon('deck12345678901234567890', 'token');

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toMatch(/^http:\/\/localhost:3000\/api\/anon\//);

    if (originalEnv === undefined) {
      // biome-ignore lint/performance/noDelete: must truly unset; `= undefined` coerces to string "undefined"
      delete process.env.SLIDESFLY_API_URL;
    } else {
      process.env.SLIDESFLY_API_URL = originalEnv;
    }
  });
});
