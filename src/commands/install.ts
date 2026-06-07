import type { InstallSkillOptions } from '../skill/install.js';
import { runInstallSkill } from '../skill/install.js';

export type InstallOptions = InstallSkillOptions;

export async function runInstall(options: InstallOptions): Promise<never> {
  return runInstallSkill(options);
}
