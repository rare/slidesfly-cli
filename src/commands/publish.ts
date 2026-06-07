import { access, readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { type ApiClient, ApiError, createApiClient } from '../api.js';
import { addAnonDeck, loadConfig } from '../config.js';
import { exitError, exitOk } from '../output.js';

export interface PublishOptions {
  title?: string;
  json?: boolean;
  deckId?: string;
  visibility?: string;
}

export interface PublishDeps {
  api?: ApiClient;
}

const HTML_EXTENSIONS = new Set(['.html', '.htm']);

async function assertPublishFile(filePath: string, owned: boolean, json?: boolean): Promise<void> {
  const ext = extname(filePath).toLowerCase();
  const isHtml = HTML_EXTENSIONS.has(ext);
  const isZip = ext === '.zip';

  if (!isHtml && !isZip) {
    exitError(
      {
        code: 'INVALID_FILE',
        message: 'Publish requires an .html, .htm, or .zip file',
      },
      { json },
    );
  }

  if (isZip && !owned) {
    exitError(
      {
        code: 'INVALID_FILE',
        message: 'Multi-file (.zip) publish requires login (Pro plan)',
        hint: 'Run `slidesfly login` first, then publish the zip.',
      },
      { json },
    );
  }

  try {
    await access(filePath);
  } catch {
    exitError(
      {
        code: 'FILE_NOT_FOUND',
        message: `File not found: ${filePath}`,
      },
      { json },
    );
  }
}

export async function runPublish(
  filePath: string,
  options: PublishOptions,
  deps: PublishDeps = {},
): Promise<never> {
  const config = await loadConfig();
  await assertPublishFile(filePath, Boolean(config.api_key), options.json);

  const fileBuffer = await readFile(filePath);
  const filename = basename(filePath);
  const api = deps.api ?? createApiClient();

  try {
    if (options.deckId) {
      if (!config.api_key) {
        exitError(
          {
            code: 'AUTH_REQUIRED',
            message: 'API key required to update owned deck',
            hint: 'Run `slidesfly login` or `slidesfly login --api-key YOUR_KEY`',
          },
          { json: options.json },
        );
      }

      const result = await api.updateOwned(options.deckId, fileBuffer, filename, config.api_key);
      exitOk(result, { json: options.json });
    } else if (config.api_key) {
      const result = await api.publishOwned(
        {
          fileBuffer,
          filename,
          title: options.title,
          visibility: options.visibility,
        },
        config.api_key,
      );

      const { warnings, ...data } = result;
      exitOk(data, { json: options.json, warnings });
    } else {
      const result = await api.publishAnonymous({
        filePath,
        fileBuffer,
        filename,
        title: options.title,
      });

      await addAnonDeck({
        deck_id: result.deck_id,
        claim_token: result.claim_token,
        title: result.title,
        url: result.url,
        created_at: new Date().toISOString(),
      });

      const { warnings, ...data } = result;
      exitOk(data, { json: options.json, warnings });
    }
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
    throw err;
  }
}
