import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const moduleDir = dirname(fileURLToPath(import.meta.url));

export function getBundledSkillPath(): string {
  return join(moduleDir, '../../assets/SKILL.md');
}

export async function loadCanonicalSkill(fromUrl?: string): Promise<string> {
  if (fromUrl) {
    const response = await fetch(fromUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch skill from ${fromUrl}: HTTP ${response.status}`);
    }
    return response.text();
  }

  return readFile(getBundledSkillPath(), 'utf8');
}
