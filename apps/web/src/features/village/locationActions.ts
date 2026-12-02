/**
 * What each village location offers. The app shell (FB-09) handles a
 * `VillageAction` by opening the matching feature screen; the village
 * itself never changes state.
 */
export type VillageAction =
  | "open_activities"
  | "open_tree"
  | "open_leaderboard"
  | "open_observatory"
  | "open_wishes"
  | "open_market"
  | "enter_cottage"
  | "open_diary";

export interface LocationAction {
  id: VillageAction;
  label: string;
}

export const LOCATION_ACTIONS: Readonly<
  Record<string, readonly LocationAction[]>
> = {
  village_square: [{ id: "open_activities", label: "See today's activities" }],
  common_tree: [
    { id: "open_tree", label: "Visit the tree" },
    { id: "open_activities", label: "Light a lantern" },
  ],
  hall_of_fame: [{ id: "open_leaderboard", label: "View the leaderboard" }],
  observatory: [{ id: "open_observatory", label: "Open the Observatory" }],
  wishing_well: [{ id: "open_wishes", label: "Make a wish" }],
  christmas_market: [{ id: "open_market", label: "Browse the market" }],
  frozen_lake: [{ id: "open_activities", label: "Take a snowfall walk" }],
  pine_woods: [{ id: "open_activities", label: "Forage for supplies" }],
  player_cottage: [
    { id: "enter_cottage", label: "Enter your cottage" },
    { id: "open_diary", label: "Open your diary" },
  ],
  post_office: [],
  kitchen: [],
};

export function actionsFor(locationId: string): readonly LocationAction[] {
  return LOCATION_ACTIONS[locationId] ?? [];
}
