import { getConfigPath, loadConfig } from '../config.js';
import { exitOk } from '../output.js';
import { getSkillInstallStatus } from '../skill/installed.js';

export interface StatusOptions {
  json?: boolean;
}

export interface StatusData {
  config_path: string;
  has_api_key: boolean;
  api_key_prefix?: string;
  anon_count: number;
  skill_latest_version: string;
  skill_installed: Array<{ runtime: string; path: string; version?: string }>;
}

function formatApiKeyPrefix(apiKey: string): string {
  const match = apiKey.match(/^(sk_(?:live|test)_)/);
  const prefix = match?.[1] ?? apiKey.slice(0, 8);
  return `${prefix}...${apiKey.slice(-4)}`;
}

export async function runStatus(options: StatusOptions): Promise<never> {
  const [config, skillStatus] = await Promise.all([loadConfig(), getSkillInstallStatus()]);
  const data: StatusData = {
    config_path: getConfigPath(),
    has_api_key: Boolean(config.api_key),
    anon_count: config.anon_decks.length,
    skill_latest_version: skillStatus.latest_version,
    skill_installed: skillStatus.installed,
  };

  if (config.api_key) {
    data.api_key_prefix = formatApiKeyPrefix(config.api_key);
  }

  if (options.json || !process.stdout.isTTY) {
    exitOk(data, { json: options.json });
  }

  const skillLine =
    data.skill_installed.length === 0
      ? `Skill: not installed (latest ${data.skill_latest_version})`
      : `Skill: ${data.skill_installed.map((s) => `${s.runtime}@${s.version ?? '?'}`).join(', ')} (latest ${data.skill_latest_version})`;

  const lines = [
    `Config: ${data.config_path}`,
    data.has_api_key ? `API key: ${data.api_key_prefix}` : 'API key: not set',
    `${data.anon_count} anonymous deck${data.anon_count === 1 ? '' : 's'}`,
    skillLine,
  ];
  process.stdout.write(`${lines.join('\n')}\n`);
  process.exit(0);
}
