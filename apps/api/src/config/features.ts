import {
  DISABLED_OPTIONAL_FEATURES,
  type OptionalFeatureFlags,
} from "@frostbound/contracts";

function isEnabled(value: string | undefined): boolean {
  return value?.trim().toLowerCase() === "true";
}

export function loadOptionalFeaturesFromEnv(
  env: NodeJS.ProcessEnv,
): OptionalFeatureFlags {
  return {
    postOffice: isEnabled(env.POST_OFFICE_ENABLED),
    secretSanta: isEnabled(env.SECRET_SANTA_ENABLED),
    kitchen: isEnabled(env.KITCHEN_ENABLED),
    cottageVisiting: isEnabled(env.COTTAGE_VISITING_ENABLED),
    purchases: isEnabled(env.PURCHASES_ENABLED),
    distribution: isEnabled(env.DISTRIBUTION_WORKER_ENABLED),
    chainIndexer: isEnabled(env.CHAIN_INDEXER_ENABLED),
    sponsoredGas: isEnabled(env.PRIVY_GAS_SPONSORSHIP_ENABLED),
  };
}

export function normalizeOptionalFeatures(
  overrides?: Partial<OptionalFeatureFlags>,
): OptionalFeatureFlags {
  return {
    ...DISABLED_OPTIONAL_FEATURES,
    ...overrides,
  };
}
