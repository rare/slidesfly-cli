import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { exitError, exitOk } from '../output.js';
import { detectRuntimes } from './detect.js';
import { appendVersionStamp } from './hash.js';
import { loadCanonicalSkill } from './load.js';
import {
  type SkillInstallTarget,
  type SkillScope,
  filterTargetsByRuntime,
  getSkillInstallTargets,
} from './paths.js';
import { parseSkillMarkdown, transformSkillForRuntime } from './transform.js';

export type InstallTargetOption = 'auto' | 'claude-code' | 'cursor' | 'all';

export interface InstallSkillOptions {
  target?: InstallTargetOption;
  scope?: SkillScope;
  force?: boolean;
  skillOnly?: boolean;
  fromUrl?: string;
  json?: boolean;
  home?: string;
  cwd?: string;
}

export interface InstallSkillResult {
  installed: string[];
}

async function resolveInstallTargets(options: InstallSkillOptions): Promise<SkillInstallTarget[]> {
  const scope = options.scope ?? 'user';
  let targets = getSkillInstallTargets({
    scope,
    home: options.home,
    cwd: options.cwd,
  });

  const target = options.target ?? 'auto';
  if (target === 'auto') {
    const detected = await detectRuntimes({
      home: options.home,
      cwd: options.cwd,
      scope,
    });
    if (detected.length > 0) {
      targets = targets.filter((entry) => detected.includes(entry.runtime));
    }
  } else if (target !== 'all') {
    targets = filterTargetsByRuntime(targets, target);
  }

  return targets;
}

async function writeSkillTarget(
  target: SkillInstallTarget,
  canonicalContent: string,
  options: InstallSkillOptions,
): Promise<string> {
  const transformed = transformSkillForRuntime(canonicalContent, target.runtime);
  const version = parseSkillMarkdown(canonicalContent).frontmatter.version ?? '0.1.0';
  const content = appendVersionStamp(transformed, version);

  try {
    const existing = await readFile(target.path, 'utf8');
    if (existing !== content && !options.force) {
      exitError(
        {
          code: 'SKILL_EXISTS',
          message: `Skill file already exists and was modified: ${target.path}`,
          hint: 'Re-run with --force to overwrite',
        },
        { json: options.json },
      );
    }
  } catch (err) {
    if (!(err instanceof Error && 'code' in err && err.code === 'ENOENT')) {
      throw err;
    }
  }

  await mkdir(dirname(target.path), { recursive: true });
  await writeFile(target.path, content, 'utf8');
  return target.path;
}

export async function installSkill(options: InstallSkillOptions = {}): Promise<InstallSkillResult> {
  const canonicalContent = await loadCanonicalSkill(options.fromUrl);
  const targets = await resolveInstallTargets(options);

  if (targets.length === 0) {
    exitError(
      {
        code: 'NO_TARGETS',
        message: 'No install targets matched the requested runtime and scope',
        hint: 'Try --target all or create ~/.claude/skills / ~/.cursor/rules first',
      },
      { json: options.json },
    );
  }

  const installed: string[] = [];
  for (const target of targets) {
    installed.push(await writeSkillTarget(target, canonicalContent, options));
  }

  return { installed };
}

export async function runInstallSkill(options: InstallSkillOptions = {}): Promise<never> {
  const result = await installSkill(options);
  exitOk(result, { json: options.json });
}
