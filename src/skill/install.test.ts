import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installSkill } from './install.js';

describe('installSkill', () => {
  let tempHome: string;
  let tempCwd: string;
  const originalHome = process.env.HOME;

  beforeEach(async () => {
    tempHome = await mkdtemp(join(tmpdir(), 'slidesfly-home-'));
    tempCwd = await mkdtemp(join(tmpdir(), 'slidesfly-cwd-'));
    process.env.HOME = tempHome;
    await mkdir(join(tempHome, '.claude', 'skills'), { recursive: true });
    await mkdir(join(tempHome, '.cursor', 'rules'), { recursive: true });
  });

  afterEach(async () => {
    process.env.HOME = originalHome;
    await rm(tempHome, { recursive: true, force: true });
    await rm(tempCwd, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('installs Claude and Cursor user skill files with auto target', async () => {
    const result = await installSkill({ target: 'auto', home: tempHome });

    expect(result.installed).toEqual([
      join(tempHome, '.claude', 'skills', 'slidesfly', 'SKILL.md'),
      join(tempHome, '.cursor', 'rules', 'slidesfly.mdc'),
    ]);

    expect(result.installed).toHaveLength(2);
    const claudePath = result.installed[0];
    const cursorPath = result.installed[1];
    if (!claudePath || !cursorPath) {
      throw new Error('expected Claude and Cursor install paths');
    }

    const claudeSkill = await readFile(claudePath, 'utf8');
    expect(claudeSkill).toContain('name: slidesfly');
    expect(claudeSkill).toContain('<!-- slidesfly-skill version: 0.1.0 -->');

    const cursorRule = await readFile(cursorPath, 'utf8');
    expect(cursorRule).toContain('alwaysApply: false');
    expect(cursorRule).toContain("globs: ['**/*.html', '**/*.htm']");
  });

  it('installs project-scoped Cursor rule', async () => {
    const result = await installSkill({
      target: 'cursor',
      scope: 'project',
      home: tempHome,
      cwd: tempCwd,
    });

    expect(result.installed).toEqual([join(tempCwd, '.cursor', 'rules', 'slidesfly.mdc')]);
  });

  it('errors when an existing file was modified without force', async () => {
    const claudePath = join(tempHome, '.claude', 'skills', 'slidesfly', 'SKILL.md');
    await mkdir(join(tempHome, '.claude', 'skills', 'slidesfly'), { recursive: true });
    await writeFile(claudePath, '# customized skill', 'utf8');

    vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`exit:${code ?? 0}`);
    }) as never);

    await expect(
      installSkill({ target: 'claude-code', home: tempHome, json: true }),
    ).rejects.toThrow('exit:1');
  });

  it('overwrites modified files with --force', async () => {
    const claudePath = join(tempHome, '.claude', 'skills', 'slidesfly', 'SKILL.md');
    await mkdir(join(tempHome, '.claude', 'skills', 'slidesfly'), { recursive: true });
    await writeFile(claudePath, '# customized skill', 'utf8');

    const result = await installSkill({
      target: 'claude-code',
      home: tempHome,
      force: true,
    });

    expect(result.installed).toHaveLength(1);
    const installedPath = result.installed[0];
    if (!installedPath) {
      throw new Error('expected one install path');
    }
    const content = await readFile(installedPath, 'utf8');
    expect(content).toContain('name: slidesfly');
    expect(content).not.toBe('# customized skill');
  });

  it('loads skill content from --from-url', async () => {
    const customSkill = `---
name: slidesfly
description: Custom fetched skill
version: 0.1.0
license: MIT
---
# Custom
`;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => customSkill,
      }),
    );

    const result = await installSkill({
      target: 'claude-code',
      home: tempHome,
      fromUrl: 'https://slidesfly.com/SKILL.md',
    });

    expect(result.installed).toHaveLength(1);
    const installedPath = result.installed[0];
    if (!installedPath) {
      throw new Error('expected one install path');
    }
    const content = await readFile(installedPath, 'utf8');
    expect(content).toContain('# Custom');
    vi.unstubAllGlobals();
  });
});
