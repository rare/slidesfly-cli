import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { getSkillDescription, parseSkillMarkdown, transformSkillForRuntime } from './transform.js';

const repoRoot = join(fileURLToPath(new URL('.', import.meta.url)), '../..');
const canonicalSkill = readFileSync(join(repoRoot, 'assets/SKILL.md'), 'utf8');

describe('parseSkillMarkdown', () => {
  it('extracts frontmatter keys and body', () => {
    const parsed = parseSkillMarkdown(canonicalSkill);
    expect(parsed.frontmatter.name).toBe('slidesfly');
    expect(parsed.frontmatter.version).toBe('0.1.0');
    expect(parsed.body).toContain('# Slidesfly Skill');
  });
});

describe('getSkillDescription', () => {
  it('reads multiline description block', () => {
    const description = getSkillDescription(canonicalSkill);
    expect(description).toContain('Publish or share an existing local HTML deck');
    expect(description).toContain('DO NOT use this skill to generate the HTML deck');
  });
});

describe('transformSkillForRuntime', () => {
  it('keeps Claude-native YAML frontmatter', () => {
    const output = transformSkillForRuntime(canonicalSkill, 'claude-code');
    expect(output.startsWith('---\n')).toBe(true);
    expect(output).toContain('name: slidesfly');
    expect(output).toContain('version: 0.1.0');
    expect(output).toContain('license: MIT');
    expect(output).toContain('# Slidesfly Skill');
    expect(output).not.toContain('alwaysApply');
  });

  it('transforms to Cursor .mdc frontmatter', () => {
    const output = transformSkillForRuntime(canonicalSkill, 'cursor');
    expect(output).toContain('alwaysApply: false');
    expect(output).toContain("globs: ['**/*.html', '**/*.htm']");
    expect(output).toContain('description: |');
    expect(output).toContain('# Slidesfly Skill');
    expect(output).not.toContain('name: slidesfly');
  });
});
