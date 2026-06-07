export type SkillRuntime = 'claude-code' | 'cursor';

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/;

export interface ParsedSkill {
  frontmatter: Record<string, string>;
  body: string;
}

export function parseSkillMarkdown(content: string): ParsedSkill {
  const match = content.match(FRONTMATTER_RE);
  if (!match) {
    return { frontmatter: {}, body: content };
  }

  const frontmatterBlock = match[1] ?? '';
  const body = match[2] ?? content;

  const frontmatter: Record<string, string> = {};
  for (const line of frontmatterBlock.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const separator = trimmed.indexOf(':');
    if (separator === -1) {
      continue;
    }
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (value.startsWith('|')) {
      continue;
    }
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    frontmatter[key] = value;
  }

  return {
    frontmatter,
    body,
  };
}

function extractBlockScalar(content: string, key: string): string | undefined {
  const lines = content.split('\n');
  const keyPrefix = `${key}:`;
  const startIndex = lines.findIndex((line) => line.trimStart().startsWith(keyPrefix));
  if (startIndex === -1) {
    return undefined;
  }

  const firstLine = lines[startIndex];
  if (!firstLine) {
    return undefined;
  }
  const inlineValue = firstLine.slice(firstLine.indexOf(':') + 1).trim();
  if (inlineValue && !inlineValue.startsWith('|') && !inlineValue.startsWith('>')) {
    return inlineValue.replace(/^['"]|['"]$/g, '');
  }

  const blockLines: string[] = [];
  for (let i = startIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line === undefined) {
      break;
    }
    if (line.length > 0 && !/^\s/.test(line)) {
      break;
    }
    blockLines.push(line.replace(/^\s{2}/, ''));
  }

  return blockLines.join('\n').trimEnd();
}

export function getSkillDescription(content: string): string {
  const block = extractBlockScalar(content, 'description');
  if (block) {
    return block;
  }
  return parseSkillMarkdown(content).frontmatter.description ?? '';
}

function yamlQuote(value: string): string {
  if (value.includes('\n')) {
    const indented = value
      .split('\n')
      .map((line) => `  ${line}`)
      .join('\n');
    return `|\n${indented}`;
  }
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export function transformSkillForRuntime(content: string, runtime: SkillRuntime): string {
  const description = getSkillDescription(content);
  const { body } = parseSkillMarkdown(content);

  if (runtime === 'claude-code') {
    const version = parseSkillMarkdown(content).frontmatter.version ?? '0.1.0';
    const license = parseSkillMarkdown(content).frontmatter.license ?? 'MIT';
    return [
      '---',
      'name: slidesfly',
      `description: ${yamlQuote(description)}`,
      `version: ${version}`,
      `license: ${license}`,
      '---',
      body.trimStart(),
    ].join('\n');
  }

  return [
    '---',
    `description: ${yamlQuote(description)}`,
    'alwaysApply: false',
    "globs: ['**/*.html', '**/*.htm']",
    '---',
    body.trimStart(),
  ].join('\n');
}
