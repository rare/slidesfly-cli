import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type CliJsonOutput,
  exitError,
  exitOk,
  printError,
  printOk,
  shouldUseJson,
} from './output.js';

describe('shouldUseJson', () => {
  const originalIsTTY = process.stdout.isTTY;

  afterEach(() => {
    Object.defineProperty(process.stdout, 'isTTY', {
      value: originalIsTTY,
      configurable: true,
    });
  });

  it('returns true when --json is set', () => {
    Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });
    expect(shouldUseJson({ json: true })).toBe(true);
  });

  it('returns true when stdout is not a TTY', () => {
    Object.defineProperty(process.stdout, 'isTTY', { value: false, configurable: true });
    expect(shouldUseJson({})).toBe(true);
  });

  it('returns false when TTY and --json not set', () => {
    Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });
    expect(shouldUseJson({})).toBe(false);
  });
});

describe('printOk', () => {
  let stdout: string[];
  const originalWrite = process.stdout.write;
  const originalIsTTY = process.stdout.isTTY;

  beforeEach(() => {
    stdout = [];
    process.stdout.write = ((chunk: string | Uint8Array) => {
      stdout.push(String(chunk));
      return true;
    }) as typeof process.stdout.write;
  });

  afterEach(() => {
    process.stdout.write = originalWrite;
    Object.defineProperty(process.stdout, 'isTTY', {
      value: originalIsTTY,
      configurable: true,
    });
  });

  it('writes parseable CliJsonOutput in JSON mode', () => {
    Object.defineProperty(process.stdout, 'isTTY', { value: false, configurable: true });

    printOk(
      {
        url: 'https://slidesfly.xyz/d/deck123',
        claim_token: 'secret',
      },
      {
        warnings: [{ code: 'ANONYMOUS_LOCAL_ONLY', message: 'Login to claim' }],
      },
    );

    const parsed = JSON.parse(stdout.join('')) as CliJsonOutput;
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data).toEqual({
        url: 'https://slidesfly.xyz/d/deck123',
        claim_token: 'secret',
      });
      expect(parsed.warnings).toEqual([
        { code: 'ANONYMOUS_LOCAL_ONLY', message: 'Login to claim' },
      ]);
    }
  });

  it('prints human-readable output without claim_token when TTY', () => {
    Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });

    printOk(
      {
        url: 'https://slidesfly.xyz/d/deck123',
        claim_token: 'secret',
      },
      {
        warnings: [{ code: 'ANONYMOUS_LOCAL_ONLY', message: 'Login to claim' }],
      },
    );

    const output = stdout.join('');
    expect(output).toContain('https://slidesfly.xyz/d/deck123');
    expect(output).toContain('Login to claim');
    expect(output).not.toContain('secret');
    expect(output).not.toContain('claim_token');
  });
});

describe('printError', () => {
  let stdout: string[];
  const originalWrite = process.stdout.write;
  const originalIsTTY = process.stdout.isTTY;

  beforeEach(() => {
    stdout = [];
    process.stdout.write = ((chunk: string | Uint8Array) => {
      stdout.push(String(chunk));
      return true;
    }) as typeof process.stdout.write;
  });

  afterEach(() => {
    process.stdout.write = originalWrite;
    Object.defineProperty(process.stdout, 'isTTY', {
      value: originalIsTTY,
      configurable: true,
    });
  });

  it('writes parseable error envelope in JSON mode', () => {
    Object.defineProperty(process.stdout, 'isTTY', { value: false, configurable: true });

    printError({
      code: 'QUOTA_EXCEEDED',
      message: 'Daily anonymous publish limit reached',
      hint: 'slidesfly login',
    });

    const parsed = JSON.parse(stdout.join('')) as CliJsonOutput;
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error).toEqual({
        code: 'QUOTA_EXCEEDED',
        message: 'Daily anonymous publish limit reached',
        hint: 'slidesfly login',
      });
    }
  });

  it('writes human-readable error when TTY', () => {
    Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });

    printError({
      code: 'QUOTA_EXCEEDED',
      message: 'Daily anonymous publish limit reached',
      hint: 'slidesfly login',
    });

    const output = stdout.join('');
    expect(output).toContain('QUOTA_EXCEEDED');
    expect(output).toContain('Daily anonymous publish limit reached');
    expect(output).toContain('slidesfly login');
  });
});

describe('exitOk / exitError', () => {
  it('exitOk prints and exits with code 0', () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('exit');
    }) as never);
    const writeSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    expect(() => exitOk({ url: 'https://slidesfly.xyz/d/x' }, { json: true })).toThrow('exit');
    expect(exitSpy).toHaveBeenCalledWith(0);
    expect(writeSpy).toHaveBeenCalled();

    exitSpy.mockRestore();
    writeSpy.mockRestore();
  });

  it('exitError prints and exits with code 1', () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('exit');
    }) as never);
    const writeSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    expect(() =>
      exitError({ code: 'AUTH_INVALID', message: 'Invalid API key' }, { json: true }),
    ).toThrow('exit');
    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(writeSpy).toHaveBeenCalled();

    exitSpy.mockRestore();
    writeSpy.mockRestore();
  });
});
