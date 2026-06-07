import { describe, expect, it } from 'vitest';
import { filterTargetsByRuntime, getSkillInstallTargets } from './paths.js';

describe('getSkillInstallTargets', () => {
  it('returns Claude and Cursor user paths by default', () => {
    const targets = getSkillInstallTargets({ home: '/home/test', cwd: '/proj' });
    expect(targets).toEqual([
      {
        runtime: 'claude-code',
        path: '/home/test/.claude/skills/slidesfly/SKILL.md',
      },
      {
        runtime: 'cursor',
        path: '/home/test/.cursor/rules/slidesfly.mdc',
      },
    ]);
  });

  it('returns project-scoped Cursor path only', () => {
    const targets = getSkillInstallTargets({
      scope: 'project',
      home: '/home/test',
      cwd: '/proj/app',
    });
    expect(targets).toEqual([
      {
        runtime: 'cursor',
        path: '/proj/app/.cursor/rules/slidesfly.mdc',
      },
    ]);
  });
});

describe('filterTargetsByRuntime', () => {
  const targets = getSkillInstallTargets({ home: '/home/test' });

  it('filters to a single runtime', () => {
    expect(filterTargetsByRuntime(targets, 'cursor')).toEqual([targets[1]]);
  });

  it('returns all targets for all', () => {
    expect(filterTargetsByRuntime(targets, 'all')).toEqual(targets);
  });
});
