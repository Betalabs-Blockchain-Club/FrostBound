import type {
  LeaderboardSnapshot,
  PlayerAchievement,
} from "@frostbound/contracts";
import { requestApi } from "../../lib/api.js";

export async function fetchLeaderboard(
  limit = 25,
): Promise<LeaderboardSnapshot> {
  const response = await requestApi<LeaderboardSnapshot>(
    `/v1/leaderboards?limit=${encodeURIComponent(String(limit))}`,
  );
  return response.data;
}

export async function fetchMyAchievements(): Promise<PlayerAchievement[]> {
  const response = await requestApi<{ achievements: PlayerAchievement[] }>(
    "/v1/achievements/me",
  );
  return response.data.achievements;
}
