import { createHash } from 'node:crypto';

export function hashContent(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

export function appendVersionStamp(content: string, version: string): string {
  const stamp = `<!-- slidesfly-skill version: ${version} -->`;
  if (content.includes(stamp)) {
    return content;
  }
  return `${content.trimEnd()}\n\n${stamp}\n`;
}
