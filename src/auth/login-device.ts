import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
import { createApiClient } from '../api.js';
import { codeChallengeS256, generateCodeVerifier } from './pkce.js';

function getDefaultBaseUrl(): string {
  return process.env.SLIDESFLY_API_URL ?? 'https://slidesfly.com';
}

export function printVerificationUrl(baseUrl: string, state: string): void {
  const normalized = baseUrl.replace(/\/$/, '');
  const url = `${normalized}/cli/code?state=${encodeURIComponent(state)}`;
  process.stdout.write(`Open this URL in a browser to authorize:\n${url}\n`);
}

export interface PromptUserCodeOptions {
  promptCode?: () => Promise<string>;
}

export async function promptUserCode(options: PromptUserCodeOptions = {}): Promise<string> {
  if (options.promptCode) {
    const raw = await options.promptCode();
    return raw.trim();
  }

  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    const raw = await new Promise<string>((resolve) => {
      rl.question('Enter code: ', resolve);
    });
    return raw.trim();
  } finally {
    rl.close();
  }
}

export interface RunDeviceLoginOptions {
  baseUrl?: string;
  registerDeviceAuth?: (params: {
    state: string;
    challenge: string;
    challengeMethod?: 'S256';
  }) => Promise<{ registered: boolean }>;
  exchangeDeviceCode?: (
    userCode: string,
    state: string,
    codeVerifier: string,
  ) => Promise<{ apiKey: string; prefix: string }>;
  promptCode?: () => Promise<string>;
}

export async function runDeviceLogin(
  options: RunDeviceLoginOptions = {},
): Promise<{ apiKey: string; prefix: string }> {
  const baseUrl = (options.baseUrl ?? getDefaultBaseUrl()).replace(/\/$/, '');
  const verifier = generateCodeVerifier();
  const challenge = codeChallengeS256(verifier);
  const state = randomBytes(16).toString('base64url');

  const register =
    options.registerDeviceAuth ??
    (async (params: { state: string; challenge: string; challengeMethod?: 'S256' }) => {
      const client = createApiClient({ baseUrl });
      return client.registerDeviceAuth(params.state, params.challenge, params.challengeMethod);
    });

  await register({ state, challenge, challengeMethod: 'S256' });

  printVerificationUrl(baseUrl, state);

  const userCode = await promptUserCode({ promptCode: options.promptCode });

  const exchange =
    options.exchangeDeviceCode ??
    (async (code: string, authState: string, codeVerifier: string) => {
      const client = createApiClient({ baseUrl });
      return client.exchangeDeviceCode(code, authState, codeVerifier);
    });

  return exchange(userCode, state, verifier);
}
