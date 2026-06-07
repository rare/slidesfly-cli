import { describe, expect, it, vi } from 'vitest';
import { runPkceLogin } from './login-pkce.js';

describe('runPkceLogin', () => {
  it('orchestrates PKCE flow with injected dependencies', async () => {
    const openBrowser = vi.fn().mockResolvedValue(undefined);
    const exchangeCliAuth = vi.fn().mockResolvedValue({
      apiKey: 'sk_live_test_key',
      prefix: 'sk_live_te',
    });

    let capturedState: string | undefined;
    const beginLoopback = vi.fn().mockImplementation(async (opts: { expectedState: string }) => {
      capturedState = opts.expectedState;
      return {
        redirectUri: 'http://127.0.0.1:54321/callback',
        waitForCallback: vi.fn().mockResolvedValue({
          code: 'auth-code-abc',
          state: opts.expectedState,
          redirectUri: 'http://127.0.0.1:54321/callback',
        }),
      };
    });

    const result = await runPkceLogin({
      baseUrl: 'http://localhost:3000',
      openBrowser,
      beginLoopback,
      exchangeCliAuth,
    });

    expect(result).toEqual({ apiKey: 'sk_live_test_key', prefix: 'sk_live_te' });
    expect(beginLoopback).toHaveBeenCalledOnce();
    expect(capturedState).toBeDefined();

    expect(openBrowser).toHaveBeenCalledOnce();
    const authUrl = openBrowser.mock.calls[0]?.[0] as string;
    expect(authUrl).toMatch(/^http:\/\/localhost:3000\/cli\/auth\?/);
    const parsed = new URL(authUrl);
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsed.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:54321/callback');
    expect(parsed.searchParams.get('state')).toBe(capturedState);
    expect(parsed.searchParams.get('code_challenge')).toBeTruthy();

    expect(exchangeCliAuth).toHaveBeenCalledWith('auth-code-abc', expect.any(String));
  });
});
