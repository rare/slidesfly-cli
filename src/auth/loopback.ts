import { type Server, createServer } from 'node:http';
import { URL } from 'node:url';

export interface CallbackResult {
  code: string;
  state: string;
  redirectUri: string;
}

export interface WaitForCallbackOptions {
  expectedState: string;
  timeoutMs?: number;
}

export interface LoopbackSession {
  redirectUri: string;
  waitForCallback(): Promise<CallbackResult>;
  close(): Promise<void>;
}

const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;

export async function beginLoopback(options: WaitForCallbackOptions): Promise<LoopbackSession> {
  const { expectedState, timeoutMs = DEFAULT_TIMEOUT_MS } = options;

  return new Promise((resolve, reject) => {
    const server = createServer();

    server.on('error', reject);

    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close();
        reject(new Error('Failed to bind loopback server'));
        return;
      }

      const redirectUri = `http://127.0.0.1:${address.port}/callback`;

      resolve({
        redirectUri,
        waitForCallback: () =>
          waitForCallbackOnServer(server, redirectUri, expectedState, timeoutMs),
        close: () =>
          new Promise<void>((closeResolve, closeReject) => {
            server.close((err) => (err ? closeReject(err) : closeResolve()));
          }),
      });
    });
  });
}

export async function waitForCallback(options: WaitForCallbackOptions): Promise<CallbackResult> {
  const session = await beginLoopback(options);
  try {
    return await session.waitForCallback();
  } finally {
    await session.close().catch(() => undefined);
  }
}

function waitForCallbackOnServer(
  server: Server,
  redirectUri: string,
  expectedState: string,
  timeoutMs: number,
): Promise<CallbackResult> {
  return new Promise((resolve, reject) => {
    let settled = false;

    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      server.close();
      reject(new Error('Callback timeout'));
    }, timeoutMs);

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      server.close();
      reject(err);
    };

    const succeed = (result: CallbackResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      server.close(() => resolve(result));
    };

    server.once('request', (req, res) => {
      if (!req.url) {
        res.writeHead(400);
        res.end('Bad request');
        return;
      }

      const url = new URL(req.url, redirectUri);
      if (url.pathname !== '/callback') {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      const code = url.searchParams.get('code');
      const state = url.searchParams.get('state');

      if (!code || !state) {
        res.writeHead(400);
        res.end('Missing code or state');
        return;
      }

      if (state !== expectedState) {
        res.writeHead(400);
        res.end('State mismatch');
        req.socket?.destroy();
        fail(new Error('State mismatch'));
        return;
      }

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        '<!DOCTYPE html><html><body><p>Login successful. You can close this window.</p></body></html>',
      );
      req.socket?.destroy();

      succeed({ code, state, redirectUri });
    });
  });
}
