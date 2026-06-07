import { access, readFile } from 'node:fs/promises';
import { loadCanonicalSkill } from './load.js';
import { type SkillInstallTarget, getSkillInstallTargets } from './paths.js';
import { parseSkillMarkdown } from './transform.js';

export interface InstalledSkillEntry {
  runtime: SkillInstallTarget['runtime'];
  path: string;
  version?: string;
}

export interface SkillInstallStatus {
  installed: InstalledSkillEntry[];
  latest_version: string;
}

export async function getSkillInstallStatus(options?: {
  home?: string;
  cwd?: string;
}): Promise<SkillInstallStatus> {
  const targets = getSkillInstallTargets(options);
  const installed: InstalledSkillEntry[] = [];

  for (const target of targets) {
    try {
      await access(target.path);
      const content = await readFile(target.path, 'utf8');
      const { frontmatter } = parseSkillMarkdown(content);
      installed.push({
        runtime: target.runtime,
        path: target.path,
        version: frontmatter.version,
      });
    } catch {
      // not installed at this path
    }
  }

  const canonical = parseSkillMarkdown(await loadCanonicalSkill());
  return {
    installed,
    latest_version: canonical.frontmatter.version ?? '0.0.0',
  };
}
