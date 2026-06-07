#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import { runAllowlist } from './commands/allowlist.js';
import { runClaim } from './commands/claim.js';
import { runDelete } from './commands/delete.js';
import { runExpire } from './commands/expire.js';
import { type InstallOptions, runInstall } from './commands/install.js';
import { runList } from './commands/list.js';
import { runLogin } from './commands/login.js';
import { runLogout } from './commands/logout.js';
import { runOpen } from './commands/open.js';
import { runPassword } from './commands/password.js';
import { runPublish } from './commands/publish.js';
import { runStatus } from './commands/status.js';
import { type UninstallOptions, runUninstall } from './commands/uninstall.js';
import { runVisibility } from './commands/visibility.js';
import { setApiKey } from './config.js';

function readVersion(): string {
  try {
    const pkgPath = join(dirname(fileURLToPath(import.meta.url)), '../package.json');
    return JSON.parse(readFileSync(pkgPath, 'utf8')).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

const program = new Command();
program
  .name('slidesfly')
  .description('Publish HTML decks to Slidesfly')
  .version(readVersion())
  .option('--api-key <key>', 'API key override')
  .hook('preAction', async (thisCommand) => {
    const opts = thisCommand.opts();
    if (opts.apiKey) {
      await setApiKey(opts.apiKey);
    }
  });

program
  .command('install')
  .description('Install Slidesfly agent skill for Claude Code and Cursor')
  .option('--target <target>', 'auto, claude-code, cursor, or all', 'auto')
  .option('--scope <scope>', 'user or project', 'user')
  .option('--force', 'Overwrite modified skill files')
  .option('--skill-only', 'Install skill files only')
  .option('--from-url <url>', 'Fetch canonical SKILL.md from URL')
  .option('--json', 'Output JSON')
  .action(
    async (options: {
      target?: string;
      scope?: string;
      force?: boolean;
      skillOnly?: boolean;
      fromUrl?: string;
      json?: boolean;
    }) => {
      await runInstall({
        target: options.target as InstallOptions['target'],
        scope: options.scope as InstallOptions['scope'],
        force: options.force,
        skillOnly: options.skillOnly,
        fromUrl: options.fromUrl,
        json: options.json,
      });
    },
  );

program
  .command('publish')
  .description('Publish an HTML deck anonymously')
  .argument('<file>', 'Path to .html file')
  .option('--title <title>', 'Deck title')
  .option('--id <deckId>', 'Update existing owned deck')
  .option('--visibility <v>', 'public, unlisted, or private (owned publish only)')
  .option('--json', 'Output JSON')
  .action(
    async (
      file: string,
      options: { title?: string; deckId?: string; visibility?: string; json?: boolean },
    ) => {
      await runPublish(file, {
        title: options.title,
        deckId: options.deckId,
        visibility: options.visibility,
        json: options.json,
      });
    },
  );

program
  .command('list')
  .description('List anonymous decks from local config')
  .option('--json', 'Output JSON')
  .action(async (options: { json?: boolean }) => {
    await runList(options);
  });

program
  .command('open')
  .description('Open a deck URL in the default browser')
  .argument('<deck_id>', 'Deck ID')
  .option('--json', 'Output JSON')
  .action(async (deckId: string, options: { json?: boolean }) => {
    await runOpen(deckId, options);
  });

program
  .command('delete')
  .description('Delete an anonymous deck')
  .argument('<deck_id>', 'Deck ID')
  .option('--json', 'Output JSON')
  .action(async (deckId: string, options: { json?: boolean }) => {
    await runDelete(deckId, options);
  });

program
  .command('visibility')
  .description('Change deck visibility (anonymous decks are limited)')
  .argument('<deck_id>', 'Deck ID')
  .argument('<visibility>', 'public, unlisted, or private')
  .option('--json', 'Output JSON')
  .action(async (deckId: string, visibility: string, options: { json?: boolean }) => {
    await runVisibility(deckId, visibility, options);
  });

program
  .command('expire')
  .description('Set or clear deck link expiry (Pro plan)')
  .argument('<deck_id>', 'Deck ID')
  .argument('<when>', 'Duration (7d, 24h, 30m), ISO-8601 timestamp, or off')
  .option('--json', 'Output JSON')
  .action(async (deckId: string, when: string, options: { json?: boolean }) => {
    await runExpire(deckId, when, options);
  });

program
  .command('password')
  .description('Set or clear a deck password (Pro plan)')
  .argument('<deck_id>', 'Deck ID')
  .argument('<password>', 'Password to set, or off to remove protection')
  .option('--json', 'Output JSON')
  .action(async (deckId: string, password: string, options: { json?: boolean }) => {
    await runPassword(deckId, password, options);
  });

program
  .command('allowlist')
  .description('Set or clear a deck email allowlist (Pro plan)')
  .argument('<deck_id>', 'Deck ID')
  .argument('<emails...>', 'Emails to allow, or off to remove the allowlist')
  .option('--json', 'Output JSON')
  .action(async (deckId: string, emails: string[], options: { json?: boolean }) => {
    await runAllowlist(deckId, emails, options);
  });

program
  .command('login')
  .description('Log in via browser PKCE flow (or store an API key)')
  .option('--api-key <key>', 'Store API key in local config (fallback)')
  .option('--code', 'Use device code flow (headless / SSH)')
  .option('--no-claim', 'Skip auto-claiming anonymous decks after login')
  .option('--json', 'Output JSON')
  .action(
    async (options: { apiKey?: string; code?: boolean; noClaim?: boolean; json?: boolean }) => {
      await runLogin({
        apiKey: options.apiKey,
        code: options.code,
        noClaim: options.noClaim,
        json: options.json,
      });
    },
  );

program
  .command('claim')
  .description('Claim anonymous decks to your account')
  .argument('[deck_id]', 'Optional deck ID to claim from local config')
  .option('--json', 'Output JSON')
  .action(async (deckId: string | undefined, options: { json?: boolean }) => {
    await runClaim(deckId, options);
  });

program
  .command('logout')
  .description('Clear stored API key')
  .option('--json', 'Output JSON')
  .action(async (options: { json?: boolean }) => {
    await runLogout(options);
  });

program
  .command('status')
  .description('Show CLI config status')
  .option('--json', 'Output JSON')
  .action(async (options: { json?: boolean }) => {
    await runStatus(options);
  });

program
  .command('uninstall')
  .description('Remove installed Slidesfly agent skill files')
  .option('--scope <scope>', 'user, project, or omit for both')
  .option('--json', 'Output JSON')
  .action(async (options: { scope?: string; json?: boolean }) => {
    await runUninstall({
      scope: options.scope as UninstallOptions['scope'],
      json: options.json,
    });
  });

program.parse();
