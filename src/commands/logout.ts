import { clearApiKey } from '../config.js';
import { exitOk } from '../output.js';

export interface LogoutOptions {
  json?: boolean;
}

export async function runLogout(options: LogoutOptions): Promise<never> {
  await clearApiKey();
  exitOk({ logged_out: true }, { json: options.json });
}
