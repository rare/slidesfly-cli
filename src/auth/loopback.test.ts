import http from 'node:http';
import { describe, expect, it } from 'vitest';
import { beginLoopback } from './loopback.js';

describe.sequential('loopback', () => {
  it('beginLoopback resolves callback when state and code match', async () => {
    const expectedState = 'test-state-123';

    const session = await beginLoopback({ expectedState, timeoutMs: 5000 });

    expect(session.redirectUri).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/callback$/);

    const callbackPromise = session.waitForCallback();

    await new Promise<void>((resolve, reject) => {
      http
        .get(
          `${session.redirectUri}?code=auth-code-xyz&state=${encodeURIComponent(expectedState)}`,
          (res) => {
            res.resume();
            res.on('end', () => resolve());
            res.on('error', reject);
          },
        )
        .on('error', reject);
    });

    const result = await callbackPromise;
    expect(result).toEqual({
      code: 'auth-code-xyz',
      state: expectedState,
      redirectUri: session.redirectUri,
    });
  });

  it('rejects when state does not match', async () => {
    const session = await beginLoopback({ expectedState: 'expected-state', timeoutMs: 5000 });

    const callbackPromise = session.waitForCallback();
    const assertion = expect(callbackPromise).rejects.toThrow(/state/i);

    await new Promise<void>((resolve, reject) => {
      http
        .get(`${session.redirectUri}?code=auth-code&state=wrong-state`, (res) => {
          res.resume();
          res.on('end', () => resolve());
          res.on('error', reject);
        })
        .on('error', reject);
    });

    await assertion;
  });

  it('rejects on timeout when no callback arrives', async () => {
    const session = await beginLoopback({ expectedState: 'slow-state', timeoutMs: 100 });
    await expect(session.waitForCallback()).rejects.toThrow(/timeout/i);
  });
});
