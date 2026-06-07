import { randomBytes } from 'node:crypto';
import { createApiClient } from '../api.js';
import { type LoopbackSession, beginLoopback } from './loopback.js';
import { codeChallengeS256, generateCodeVerifier } from './pkce.js';

export interface RunPkceLoginOptions {
  baseUrl?: string;
  openBrowser?: (url: string) => Promise<void>;
  beginLoopback?: (options: {
    expectedState: string;
    timeoutMs?: number;
  }) => Promise<LoopbackSession>;
  exchangeCliAuth?: (
    code: string,
    codeVerifier: string,
  ) => Promise<{ apiKey: string; prefix: string }>;
}

function getDefaultBaseUrl(): string {
  return process.env.SLIDESFLY_API_URL ?? 'https://slidesfly.com';
}

async function defaultOpenBrowser(url: string): Promise<void> {
  const { spawn } = await import('node:child_process');

  const platform = process.platform;
  let command: string;
  let args: string[];

  if (platform === 'darwin') {
    command = 'open';
    args = [url];
  } else if (platform === 'win32') {
    command = 'cmd';
    args = ['/c', 'start', '', url];
  } else {
    command = 'xdg-open';
    args = [url];
  }

  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'ignore', detached: true });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`Failed to open browser (exit ${code ?? 'unknown'})`));
    });
  });
}

export async function runPkceLogin(
  options: RunPkceLoginOptions = {},
): Promise<{ apiKey: string; prefix: string }> {
  const baseUrl = (options.baseUrl ?? getDefaultBaseUrl()).replace(/\/$/, '');
  const openBrowser = options.openBrowser ?? defaultOpenBrowser;
  const beginLoopbackFn = options.beginLoopback ?? beginLoopback;

  const verifier = generateCodeVerifier();
  const challenge = codeChallengeS256(verifier);
  const state = randomBytes(16).toString('base64url');

  const session = await beginLoopbackFn({ expectedState: state });

  const params = new URLSearchParams({
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    redirect_uri: session.redirectUri,
  });
  const authUrl = `${baseUrl}/cli/auth?${params.toString()}`;

  await openBrowser(authUrl);

  const { code } = await session.waitForCallback();

  const exchange =
    options.exchangeCliAuth ??
    (async (authCode: string, codeVerifier: string) => {
      const client = createApiClient({ baseUrl });
      return client.exchangeCliAuth(authCode, codeVerifier);
    });

  return exchange(code, verifier);
}
