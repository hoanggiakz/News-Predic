import type { NicheConfig } from '@htr/config';

import type { NicheSeedRepository } from '../repositories';

import {
  isEmptySeedPlan,
  planNicheSeed,
  seedStateFromConfig,
  summarizeSeedPlan,
} from './plan-niche-seed';
import type { SeedPlanSummary } from './types';

export type SeedRunResult = SeedPlanSummary & {
  /** False when the database already matched the YAML and nothing was sent. */
  applied: boolean;
};

/**
 * Spec 001 R2, BR-601: read what the database holds, plan the changes the YAML asks for and apply
 * them in one transaction. A second run finds nothing to do.
 */
export async function runNicheSeed(
  repository: NicheSeedRepository,
  config: NicheConfig,
): Promise<SeedRunResult> {
  const plan = planNicheSeed(await repository.loadSeedState(), seedStateFromConfig(config));
  const summary = summarizeSeedPlan(plan);
  if (isEmptySeedPlan(plan)) return { ...summary, applied: false };
  await repository.applySeed(plan);
  return { ...summary, applied: true };
}
