import { ACTIVITY_CATALOGUE_SNAPSHOT } from "@frostbound/contracts";
import { ActivityCatalogueRegistry } from "./catalogue.js";

/**
 * Every rule switched on, including the retired one-click dailies, so that the
 * ledger, cap and reset mechanics they exercise stay tested.
 */
export const everyActivity = new ActivityCatalogueRegistry({
  ...ACTIVITY_CATALOGUE_SNAPSHOT,
  activities: ACTIVITY_CATALOGUE_SNAPSHOT.activities.map((entry) => ({
    ...entry,
    enabled: true,
    // Real visits pay nothing; the tests still need something to count.
    reward: {
      ...entry.reward,
      resources: [{ resource: "snowflakes" as const, quantity: 2 }],
    },
  })),
  quests: ACTIVITY_CATALOGUE_SNAPSHOT.quests.map((quest) => ({
    ...quest,
    enabled: true,
  })),
});
