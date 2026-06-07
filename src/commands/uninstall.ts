import type { UninstallSkillOptions } from '../skill/uninstall.js';
import { runUninstallSkill } from '../skill/uninstall.js';

export type UninstallOptions = UninstallSkillOptions;

export async function runUninstall(options: UninstallOptions): Promise<never> {
  return runUninstallSkill(options);
}
