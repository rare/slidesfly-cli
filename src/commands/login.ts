import { ApiError } from '../api.js';
import { runDeviceLogin } from '../auth/login-device.js';
import { runPkceLogin } from '../auth/login-pkce.js';
import { claimAnonDecksFromConfig } from '../claim-anon.js';
import { setApiKey } from '../config.js';
import { exitError, exitOk } from '../output.js';

export interface LoginOptions {
  apiKey?: string;
  code?: boolean;
  json?: boolean;
  noClaim?: boolean;
}

export interface LoginDeps {
  runPkceLogin?: typeof runPkceLogin;
  runDeviceLogin?: typeof runDeviceLogin;
  claimAnonDecks?: typeof claimAnonDecksFromConfig;
}

export async function runLogin(options: LoginOptions, deps: LoginDeps = {}): Promise<never> {
  if (options.apiKey) {
    await setApiKey(options.apiKey);
    exitOk({ logged_in: true }, { json: options.json });
  }

  const loginFn = options.code
    ? (deps.runDeviceLogin ?? runDeviceLogin)
    : (deps.runPkceLogin ?? runPkceLogin);
  const claimAnonDecks = deps.claimAnonDecks ?? claimAnonDecksFromConfig;

  try {
    const { apiKey, prefix } = await loginFn();
    await setApiKey(apiKey);

    let claimResult = {
      claimed: [] as string[],
      failed: [] as Array<{ deck_id: string; reason: string }>,
    };
    if (!options.noClaim) {
      claimResult = await claimAnonDecks(apiKey);
    }

    exitOk(
      {
        logged_in: true,
        prefix,
        claimed: claimResult.claimed,
        failed: claimResult.failed,
      },
      { json: options.json },
    );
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

    if (err instanceof Error && /timeout/i.test(err.message)) {
      exitError(
        {
          code: 'LOGIN_TIMEOUT',
          message: 'Browser login timed out waiting for authorization',
          hint: 'Try again, or use `slidesfly login --api-key YOUR_KEY`',
        },
        { json: options.json },
      );
    }

    if (err instanceof Error && /state mismatch/i.test(err.message)) {
      exitError(
        {
          code: 'LOGIN_FAILED',
          message: 'Browser login failed due to invalid callback state',
          hint: 'Try `slidesfly login` again',
        },
        { json: options.json },
      );
    }

    throw err;
  }
}
