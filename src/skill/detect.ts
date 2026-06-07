import { access } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { SkillScope, SkillTarget } from './paths.js';

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export async function detectRuntimes(
  options: {
    home?: string;
    cwd?: string;
    scope?: SkillScope;
  } = {},
): Promise<SkillTarget[]> {
  const home = options.home ?? homedir();
  const scope = options.scope ?? 'user';
  const detected: SkillTarget[] = [];

  if (scope === 'project') {
    return ['cursor'];
  }

  if (
    (await pathExists(join(home, '.claude', 'skills'))) ||
    (await pathExists(join(home, '.claude')))
  ) {
    detected.push('claude-code');
  }

  if (
    (await pathExists(join(home, '.cursor', 'rules'))) ||
    (await pathExists(join(home, '.cursor')))
  ) {
    detected.push('cursor');
  }

  return detected;
}
