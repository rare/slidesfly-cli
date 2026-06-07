import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { printVerificationUrl, promptUserCode, runDeviceLogin } from './login-device.js';

describe('printVerificationUrl', () => {
  let stdout: string[];

  beforeEach(() => {
    stdout = [];
    vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: string | Uint8Array) => {
      stdout.push(String(chunk));
      return true;
    }) as typeof process.stdout.write);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prints human-readable verification URL with state', () => {
    printVerificationUrl('http://localhost:3000', 'device-state-abc');

    const output = stdout.join('');
    expect(output).toContain('http://localhost:3000/cli/code?state=device-state-abc');
    expect(output).toMatch(/open|visit|browser/i);
  });
});

describe('promptUserCode', () => {
  it('returns trimmed code from injected promptCode', async () => {
    const code = await promptUserCode({
      promptCode: async () => '  ABCD1234  ',
    });

    expect(code).toBe('ABCD1234');
  });
});

describe('runDeviceLogin', () => {
  let stdout: string[];

  beforeEach(() => {
    stdout = [];
    vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: string | Uint8Array) => {
      stdout.push(String(chunk));
      return true;
    }) as typeof process.stdout.write);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('orchestrates device code flow with injected dependencies', async () => {
    const registerDeviceAuth = vi.fn().mockResolvedValue({ registered: true });
    const exchangeDeviceCode = vi.fn().mockResolvedValue({
      apiKey: 'sk_live_device_key',
      prefix: 'sk_live_de',
    });
    const promptCode = vi.fn().mockResolvedValue('USERCODE1');

    const result = await runDeviceLogin({
      baseUrl: 'http://localhost:3000',
      registerDeviceAuth,
      exchangeDeviceCode,
      promptCode,
    });

    expect(result).toEqual({ apiKey: 'sk_live_device_key', prefix: 'sk_live_de' });
    expect(registerDeviceAuth).toHaveBeenCalledOnce();
    expect(registerDeviceAuth.mock.calls[0]?.[0]).toMatchObject({
      challengeMethod: 'S256',
    });
    expect(registerDeviceAuth.mock.calls[0]?.[0].state).toBeTruthy();
    expect(registerDeviceAuth.mock.calls[0]?.[0].challenge).toBeTruthy();

    const output = stdout.join('');
    expect(output).toContain('http://localhost:3000/cli/code?state=');

    expect(promptCode).toHaveBeenCalledOnce();
    expect(exchangeDeviceCode).toHaveBeenCalledWith(
      'USERCODE1',
      registerDeviceAuth.mock.calls[0]?.[0].state,
      expect.any(String),
    );
  });
});
