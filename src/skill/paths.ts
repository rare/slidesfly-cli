import { homedir } from 'node:os';
import { join } from 'node:path';

export type SkillTarget = 'claude-code' | 'cursor';
export type SkillScope = 'user' | 'project';

export interface SkillInstallTarget {
  runtime: SkillTarget;
  path: string;
}

export interface SkillPathsOptions {
  scope?: SkillScope;
  cwd?: string;
  home?: string;
}

function resolveHome(home?: string): string {
  return home ?? homedir();
}

function resolveCwd(cwd?: string): string {
  return cwd ?? process.cwd();
}

export function getSkillInstallTargets(options: SkillPathsOptions = {}): SkillInstallTarget[] {
  const scope = options.scope ?? 'user';
  const home = resolveHome(options.home);
  const cwd = resolveCwd(options.cwd);
  const targets: SkillInstallTarget[] = [];

  if (scope === 'user') {
    targets.push({
      runtime: 'claude-code',
      path: join(home, '.claude', 'skills', 'slidesfly', 'SKILL.md'),
    });
    targets.push({
      runtime: 'cursor',
      path: join(home, '.cursor', 'rules', 'slidesfly.mdc'),
    });
    return targets;
  }

  targets.push({
    runtime: 'cursor',
    path: join(cwd, '.cursor', 'rules', 'slidesfly.mdc'),
  });
  return targets;
}

export function filterTargetsByRuntime(
  targets: SkillInstallTarget[],
  runtime: SkillTarget | 'all',
): SkillInstallTarget[] {
  if (runtime === 'all') {
    return targets;
  }
  return targets.filter((target) => target.runtime === runtime);
}
