import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getSkillInstallStatus } from './installed.js';

describe('getSkillInstallStatus', () => {
  let tempHome: string;

  beforeEach(async () => {
    tempHome = await mkdtemp(join(tmpdir(), 'slidesfly-skill-status-'));
  });

  afterEach(async () => {
    await rm(tempHome, { recursive: true, force: true });
  });

  it('returns empty installed list when no skill files exist', async () => {
    const status = await getSkillInstallStatus({ home: tempHome });
    expect(status.installed).toEqual([]);
    expect(status.latest_version).toBe('0.1.0');
  });

  it('detects installed Claude skill version', async () => {
    const skillDir = join(tempHome, '.claude', 'skills', 'slidesfly');
    await mkdir(skillDir, { recursive: true });
    await writeFile(
      join(skillDir, 'SKILL.md'),
      '---\nname: slidesfly\nversion: 0.0.9\n---\n# body\n',
      'utf8',
    );

    const status = await getSkillInstallStatus({ home: tempHome });
    expect(status.installed).toHaveLength(1);
    expect(status.installed[0]?.runtime).toBe('claude-code');
    expect(status.installed[0]?.version).toBe('0.0.9');
  });
});
