import {
  DISABLED_OPTIONAL_FEATURES,
  type OptionalFeatureFlags,
} from "@frostbound/contracts";

/** Every implemented place is open from Level 1; no setting closes one. */
const OPEN_PLACES = {
  postOffice: true,
  secretSanta: true,
  kitchen: true,
  cottageVisiting: true,
} as const;

function isEnabled(value: string | undefined): boolean {
  return value?.trim().toLowerCase() === "true";
}

export function loadOptionalFeaturesFromEnv(
  env: NodeJS.ProcessEnv,
): OptionalFeatureFlags {
  return {
    ...OPEN_PLACES,
    chainIndexer: isEnabled(env.CHAIN_INDEXER_ENABLED),
  };
}

export function normalizeOptionalFeatures(
  overrides?: Partial<OptionalFeatureFlags>,
): OptionalFeatureFlags {
  return {
    ...DISABLED_OPTIONAL_FEATURES,
    ...OPEN_PLACES,
    ...overrides,
  };
}
