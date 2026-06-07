import { access, rm, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { exitOk } from '../output.js';
import { type SkillScope, getSkillInstallTargets } from './paths.js';

export interface UninstallSkillOptions {
  scope?: SkillScope;
  json?: boolean;
  home?: string;
  cwd?: string;
}

export interface UninstallSkillResult {
  removed: string[];
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function removeFile(path: string): Promise<boolean> {
  if (!(await pathExists(path))) {
    return false;
  }

  await rm(path, { force: true });
  return true;
}

async function removeEmptyDir(path: string): Promise<void> {
  try {
    const info = await stat(path);
    if (!info.isDirectory()) {
      return;
    }
  } catch {
    return;
  }

  try {
    await rm(path, { recursive: true, force: true });
  } catch {
    // Best effort cleanup only.
  }
}

export async function uninstallSkill(
  options: UninstallSkillOptions = {},
): Promise<UninstallSkillResult> {
  const removed: string[] = [];
  const scopes: SkillScope[] = options.scope === undefined ? ['user', 'project'] : [options.scope];

  for (const scope of scopes) {
    const targets = getSkillInstallTargets({
      scope,
      home: options.home,
      cwd: options.cwd,
    });

    for (const target of targets) {
      if (await removeFile(target.path)) {
        removed.push(target.path);
      }

      if (target.runtime === 'claude-code') {
        await removeEmptyDir(dirname(target.path));
      }
    }
  }

  return { removed };
}

export async function runUninstallSkill(options: UninstallSkillOptions = {}): Promise<never> {
  const result = await uninstallSkill(options);
  exitOk(result, { json: options.json });
}
