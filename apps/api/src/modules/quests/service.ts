import {
  DAILY_QUEST_COUNT,
  QUEST_BANK,
  QUEST_LOCALITIES,
  chooseDailyQuests,
  istDay,
  verifyAnswer,
  type DailyQuestBoard,
  type Quest,
  type QuestCompletionResult,
  type QuestLocality,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import type { ActivityService } from "../activities/service.js";
import type { QuestRepository } from "./repository.js";

export class DailyQuestService {
  constructor(
    private readonly activities: ActivityService,
    private readonly repository: QuestRepository,
    /** Read on every request, so that admin changes take effect at once. */
    private readonly source: () => readonly Quest[] = () => QUEST_BANK,
    private readonly dailyCount: (locality: string) => number = () =>
      DAILY_QUEST_COUNT,
  ) {}

  private locality(value: string): QuestLocality {
    if (!(QUEST_LOCALITIES as readonly string[]).includes(value))
      throw new ApiRouteError(404, "LOCALITY_NOT_FOUND", "Unknown locality");
    return value as QuestLocality;
  }

  /** Today's quests, chosen on the first visit and kept until midnight IST. */
  private async today(playerId: string, locality: QuestLocality, date: string) {
    const stored = await this.repository.assigned(playerId, locality, date);
    if (stored && stored.length >= this.dailyCount(locality)) return stored;
    const history = await this.repository.history(playerId, locality);
    if (stored) {
      // A place that now offers more: keep the quests already given today and
      // add the rest, so nobody loses progress when the count is raised.
      const wider = chooseDailyQuests(this.source(), locality, playerId, date, {
        ...history,
        assigned: history.assigned.filter((day) => day.date !== date),
      });
      return this.repository.extend(playerId, locality, date, wider);
    }
    return this.repository.assign(
      playerId,
      locality,
      date,
      chooseDailyQuests(this.source(), locality, playerId, date, history),
    );
  }

  async board(
    playerId: string,
    place: string,
    now: Date,
  ): Promise<DailyQuestBoard> {
    const locality = this.locality(place);
    const { date, resetsAt } = istDay(now);
    const ids = await this.today(playerId, locality, date);
    const { completed } = await this.repository.history(playerId, locality);
    // Filtering by locality again means a bad row can never leak across.
    const count = this.dailyCount(locality);
    const bank = this.source();
    const quests = ids.slice(0, count).flatMap((id) => {
      const quest = bank.find((q) => q.id === id && q.locality === locality);
      if (!quest) return [];
      const done = completed.some((c) => c.date === date && c.questId === id);
      return [{ ...quest, completed: done }];
    });
    return {
      locality,
      date,
      resetsAt,
      quests,
      shortage:
        quests.length < count
          ? `Only ${quests.length} quests are available here today.`
          : null,
    };
  }

  async complete(
    playerId: string,
    questId: string,
    body: unknown,
    now: Date,
  ): Promise<QuestCompletionResult> {
    const quest = this.source().find((q) => q.id === questId);
    if (!quest)
      throw new ApiRouteError(404, "QUEST_NOT_FOUND", "Unknown quest");
    // Only the answer is read: rewards and places are never taken from a client.
    const answer = (body as { answer?: unknown } | null)?.answer;
    return this.activities.ledger.withPlayerLock(playerId, async () => {
      const { date } = istDay(now);
      const ids = (await this.today(playerId, quest.locality, date)).slice(
        0,
        this.dailyCount(quest.locality),
      );
      if (!ids.includes(quest.id))
        throw new ApiRouteError(
          409,
          "QUEST_NOT_ASSIGNED",
          "This quest is not one of today's",
        );
      const { completed } = await this.repository.history(
        playerId,
        quest.locality,
      );
      const already = {
        questId,
        reward: quest.reward,
        alreadyCompleted: true,
      };
      if (completed.some((c) => c.date === date && c.questId === questId))
        return already;
      if (!verifyAnswer(quest.play, answer))
        throw new ApiRouteError(
          422,
          "QUEST_NOT_SOLVED",
          "That doesn't meet the objective yet. Try again.",
        );
      const first = await this.repository.complete({
        playerId,
        questId,
        locality: quest.locality,
        date,
      });
      if (!first) return already;
      await this.activities.ledger.credit({
        playerId,
        grants: quest.reward.resources,
        sourceType: "daily_quest",
        sourceId: quest.id,
        reason: `Completed quest: ${quest.title}`,
        idempotencyKey: `quest:${quest.id}:${date}`,
        timestamp: now.toISOString(),
      });
      return { questId, reward: quest.reward, alreadyCompleted: false };
    });
  }
}
