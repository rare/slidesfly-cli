# Slidefly CLI

[![npm version](https://img.shields.io/npm/v/@slidefly/cli.svg)](https://www.npmjs.com/package/@slidefly/cli)
[![CI](https://github.com/rare/slidesfly-cli/actions/workflows/ci.yml/badge.svg)](https://github.com/rare/slidesfly-cli/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/@slidefly/cli.svg)](./LICENSE)

Publish a local HTML slide deck to [Slidefly](https://slidesfly.com) and get a shareable link on `slidesfly.xyz` — from your terminal or an AI agent.

Slidefly turns a single self-contained HTML file into a hosted, shareable deck URL with a built-in reader (keyboard nav, fullscreen, mobile). It's designed to be **agent-native**: install it as a skill for Cursor, Claude Code, or Codex and let your agent publish decks for you.

## Quick start

```bash
# Publish an HTML deck anonymously (no account needed)
npx -y @slidefly/cli@latest publish ./deck.html
```

This prints a public reader URL. Decks published anonymously are stored locally so you can `list`, `open`, or `claim` them to an account later.

## Install

```bash
npm install -g @slidefly/cli
# or run on demand
npx @slidefly/cli <command>
```

Requires Node.js >= 22.

## Install as an agent skill

Let Cursor / Claude Code / Codex publish decks for you:

```bash
npx -y @slidefly/cli@latest install --target auto
```

| Agent | Where it installs |
| --- | --- |
| **Cursor** | `.cursor/skills` (reload the window after install) |
| **Claude Code** | your Claude skills directory |
| **Codex** | Codex skill paths detected by `--target auto` |

Useful flags: `--target <auto\|claude-code\|cursor\|all>`, `--scope <user\|project>`, `--force`, `--skill-only`.

## Commands

```
slidefly publish <file>            Publish an HTML deck anonymously
slidefly list                      List anonymous decks from local config
slidefly open <deck_id>            Open a deck URL in the browser
slidefly delete <deck_id>          Delete an anonymous deck
slidefly visibility <id> <vis>     Change deck visibility
slidefly login                     Log in via browser (PKCE) or store an API key
slidefly logout                    Clear stored credentials
slidefly claim <deck_id>           Claim an anonymous deck to your account
slidefly install                   Install the Slidefly agent skill
slidefly uninstall                 Remove the Slidefly agent skill

# Pro plan
slidefly expire <id> <when>        Set or clear deck link expiry
slidefly password <id> <password>  Set or clear a deck password
slidefly allowlist <id> <emails…>  Set or clear a deck email allowlist
```

Add `--json` to most commands for machine-readable output. Run `slidefly <command> --help` for details.

## Configuration

- `SLIDEFLY_API_URL` — override the API base URL (defaults to `https://slidesfly.com`).
- `--api-key <key>` — provide an API key for the current invocation.

## Development

```bash
npm install
npm run build      # tsc -> dist/
npm test           # vitest
npm run lint       # biome
npm run typecheck
```

## Publishing

Releases are published to npm with [provenance](https://docs.npmjs.com/generating-provenance-statements) via GitHub Actions. Push a `v*` tag (e.g. `v0.1.1`) to trigger a publish.

## License

[MIT](./LICENSE)
