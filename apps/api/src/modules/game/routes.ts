/**
 * Game operations. Everything under /v1/admin/game is behind one gate:
 * a signed-in, eligible administrator.
 */
import {
  ACTIVITY_CATALOGUE_SNAPSHOT,
  AUTHORITATIVE_QUESTS,
  checkGameChange,
  isLive,
  QUEST_BANK,
  QUEST_LOCALITIES,
  type GameSection,
} from "@frostbound/contracts";
import {
  ApiRouteError,
  readJsonBody,
  sendSuccess,
  type RouteContext,
} from "../../http/router.js";
import {
  requireEligiblePlayer,
  requireStaffRole,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { MarketService } from "../market/service.js";
import type { ProgressionService } from "../progression/service.js";
import type { GameSettingsService } from "./settings.js";

export interface GameRouterDeps {
  settings: GameSettingsService;
  auth: PlayerSessionResolver;
  progression: ProgressionService;
  market: MarketService;
}

const invalid = (message: string): never => {
  throw new ApiRouteError(400, "VALIDATION_ERROR", message);
};

function checkTarget(
  deps: GameRouterDeps,
  section: GameSection,
  target: string,
  value: Record<string, unknown> | null,
): void {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(target)) invalid("invalid id");
  const settings = deps.settings.get();
  if (section === "quests") {
    const known =
      QUEST_BANK.some((q) => q.id === target) || settings.quests[target];
    if (!known && value) {
      if (!target.startsWith("custom_")) invalid("new ids start with custom_");
      if (!QUEST_BANK.some((q) => q.id === value.templateId))
        invalid("a new quest reuses an existing quest's puzzle (templateId)");
      if (!value.locality || !value.title || !value.objective)
        invalid("a new quest needs a place, title and objective");
    } else if (value?.templateId && !target.startsWith("custom_"))
      invalid("only new quests take a template");
  }
  if (
    section === "rotation" &&
    !(QUEST_LOCALITIES as readonly string[]).includes(target)
  )
    invalid("unknown locality");
  // Activities and the places they happen in are always open: nothing here
  // switches them on or off.
  if (section === "activities" || section === "events")
    invalid("activities and places are always available");
  if (section === "story") {
    const known =
      AUTHORITATIVE_QUESTS.some((q) => q.id === target) ||
      settings.story[target];
    if (!known && value) {
      if (!target.startsWith("custom_")) invalid("new ids start with custom_");
      if (!value.title || !value.description || !value.requiredActivityIds)
        invalid("a new mission needs a title, description and objectives");
    }
    const activities = ACTIVITY_CATALOGUE_SNAPSHOT.activities.map((a) => a.id);
    const wanted = value?.requiredActivityIds as string[] | undefined;
    if (wanted?.some((id) => !activities.includes(id)))
      invalid("unknown activity in objectives");
  }
  if (section === "items" && !deps.market.getItem(target))
    invalid("unknown item");
}

export async function handleGameRoutes(
  ctx: RouteContext,
  deps: GameRouterDeps,
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const method = request.method ?? "GET";

  // Players read live announcements; nothing else here is public to them.
  if (method === "GET" && url.pathname === "/v1/announcements") {
    await requireEligiblePlayer(request, deps.auth);
    const items = Object.entries(deps.settings.get().announcements)
      .filter(([, a]) => isLive(a, new Date()))
      .map(([id, a]) => ({ id, title: a.title, body: a.body }));
    sendSuccess(response, requestId, { items });
    return true;
  }

  if (!url.pathname.startsWith("/v1/admin/game")) return false;
  const admin = await requireEligiblePlayer(request, deps.auth);
  requireStaffRole(admin, ["admin"]);

  if (method === "GET" && url.pathname === "/v1/admin/game") {
    const tree = await deps.progression.getTreeState();
    sendSuccess(response, requestId, {
      settings: deps.settings.get(),
      village: {
        stage: tree.currentStage,
        mode: tree.stageMode,
        automaticStage: tree.automaticStage,
        communityLevel: tree.communityLevel,
        nextStageAt: tree.nextStageAt,
        thresholds: tree.milestones.map((m) => m.thresholdPoints),
      },
      quests: QUEST_LOCALITIES.map((locality) => ({
        locality,
        quests: allQuests(deps.settings, locality),
      })),
      story: AUTHORITATIVE_QUESTS.map((q) => ({
        id: q.id,
        title: q.title,
        description: q.description,
        enabled: q.enabled,
        requiredActivityIds: q.requiredActivityIds,
      })),
      activities: ACTIVITY_CATALOGUE_SNAPSHOT.activities.map((a) => ({
        id: a.id,
        name: a.description,
        enabled: a.enabled,
      })),
      items: deps.market.listCatalogue().items.map((i) => ({
        id: i.id,
        name: i.name,
        category: i.category,
        price: i.snowflakePrice,
        enabled: i.enabled,
      })),
      history: deps.settings.history().slice(0, 50),
    });
    return true;
  }

  const match = /^\/v1\/admin\/game\/([a-z]+)(?:\/([^/]+))?$/.exec(
    url.pathname,
  );
  if (method === "PUT" && match) {
    const section = match[1] as GameSection;
    const target = match[2] ?? (section === "stage" ? "village" : "");
    const body = (await readJsonBody(request)) as {
      value?: unknown;
      reason?: unknown;
    };
    if (
      typeof body.reason !== "string" ||
      body.reason.trim().length < 3 ||
      body.reason.trim().length > 500
    )
      invalid("a reason of 3 to 500 characters is required");
    if (body.value === undefined) invalid("value is required");
    const problem = checkGameChange(section, body.value);
    if (problem) invalid(problem);
    if (section !== "stage")
      checkTarget(
        deps,
        section,
        target,
        body.value as Record<string, unknown> | null,
      );
    const record = await deps.settings.change(
      admin.playerId,
      section,
      target,
      body.value,
      (body.reason as string).trim(),
    );
    // Brings the shared village and tree up to date at once.
    if (section === "stage") await deps.progression.getTreeState();
    sendSuccess(response, requestId, { record });
    return true;
  }

  throw new ApiRouteError(404, "NOT_FOUND", "Unknown admin operation");
}

/** Every quest of a place, disabled ones included, as it now reads. */
function allQuests(settings: GameSettingsService, locality: string) {
  const live = new Map(settings.questBank().map((q) => [q.id, q]));
  const edits = settings.get().quests;
  const ids = new Set([...QUEST_BANK.map((q) => q.id), ...Object.keys(edits)]);
  return [...ids].flatMap((id) => {
    const quest =
      live.get(id) ??
      QUEST_BANK.find((q) => q.id === (edits[id]?.templateId ?? id));
    if (!quest || (edits[id]?.locality ?? quest.locality) !== locality)
      return [];
    return [
      {
        id,
        title: edits[id]?.title ?? quest.title,
        objective: edits[id]?.objective ?? quest.objective,
        difficulty: edits[id]?.difficulty ?? quest.difficulty,
        reward: edits[id]?.reward ?? quest.reward.resources[0]?.quantity ?? 0,
        enabled: edits[id]?.enabled !== false,
      },
    ];
  });
}
