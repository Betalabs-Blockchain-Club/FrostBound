import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  LeaderboardSnapshot,
  PlayerAchievement,
  ResourceBalance,
  TreeContributionRequest,
  TreeDonors,
  TreeState,
} from "@frostbound/contracts";
import type { SessionController } from "../../session/sessionController.js";
import {
  ApiRequestError,
  createAuthenticatedApiRequest,
} from "../../lib/api.js";
import { createActivitiesApi } from "../activities/api.js";
import { LeaderboardPanel } from "../leaderboard/LeaderboardPanel.js";
import { ObservatoryPanel } from "../observatory/ObservatoryPanel.js";
import {
  fetchCommunityFeed,
  fetchCommunityTransaction,
  type FeedQuery,
} from "../observatory/api.js";
import { TreePanel } from "../tree/TreePanel.js";

function errorText(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "The request could not be completed.";
}

/** Players per email lookup: 20 IDs keep the address well under the limit. */
const EMAIL_BATCH = 20;

function useAuthenticatedRequest(controller: SessionController) {
  return useMemo(
    () =>
      createAuthenticatedApiRequest({
        getToken: (forceRefresh) => controller.getAccessToken(forceRefresh),
      }),
    [controller],
  );
}

export function TreeScreen({ controller }: { controller: SessionController }) {
  const request = useAuthenticatedRequest(controller);
  const activitiesApi = useMemo(
    () =>
      createActivitiesApi({
        getToken: () => controller.getAccessToken(),
      }),
    [controller],
  );
  const [treeState, setTreeState] = useState<TreeState | null>(null);
  const [donors, setDonors] = useState<TreeDonors | null>(null);
  const [balances, setBalances] = useState<ResourceBalance[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void Promise.all([
      request<TreeState>("/v1/tree/state"),
      activitiesApi.listActivities(),
      // The board is a nicety: if it fails the gift form still works.
      request<TreeDonors>("/v1/tree/donors").catch(() => null),
    ])
      .then(([tree, activityList, board]) => {
        if (!active) return;
        setTreeState(tree);
        setDonors(board);
        setBalances(activityList.balances);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (active) setError(errorText(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activitiesApi, refresh, request]);

  async function contribute(payload: TreeContributionRequest) {
    setSubmitting(true);
    setError(null);
    try {
      await request("/v1/tree/contributions", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setRefresh((value) => value + 1);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="fb-page">
      <p className="fb-eyebrow">Community progression</p>
      <h1 className="fb-page-title">Common Christmas Tree</h1>
      <TreePanel
        treeState={treeState}
        balances={balances}
        loading={loading}
        error={error}
        submitting={submitting}
        donors={donors}
        onContribute={contribute}
      />
    </section>
  );
}

export function LeaderboardScreen({
  controller,
}: {
  controller: SessionController;
}) {
  const request = useAuthenticatedRequest(controller);
  const [snapshot, setSnapshot] = useState<LeaderboardSnapshot | null>(null);
  const [achievements, setAchievements] = useState<PlayerAchievement[]>([]);
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [emailNote, setEmailNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only staff are sent emails; everyone else just gets a refusal.
  const loadEmails = useCallback(
    (entries: LeaderboardSnapshot["entries"], isActive: () => boolean) => {
      // The server refuses addresses over 2,048 characters, so ask in batches.
      const all = entries.map((entry) => entry.playerId);
      for (let start = 0; start < all.length; start += EMAIL_BATCH) {
        const ids = all.slice(start, start + EMAIL_BATCH).join(",");
        void request<{ emails: Record<string, string> }>(
          `/v1/admin/moderation/player-emails?ids=${encodeURIComponent(ids)}`,
        )
          .then((result) => {
            if (isActive())
              setEmails((known) => ({ ...known, ...result.emails }));
          })
          .catch((cause: unknown) => {
            // Regular players are refused on purpose; only a real fault shows.
            if (
              !isActive() ||
              (cause instanceof ApiRequestError &&
                ["STAFF_ROLE_REQUIRED", "UNAUTHENTICATED"].includes(cause.code))
            )
              return;
            setEmailNote(
              cause instanceof ApiRequestError
                ? `Player emails could not be loaded (${cause.code}).`
                : "Player emails could not be loaded.",
            );
          });
      }
    },
    [request],
  );

  useEffect(() => {
    let active = true;
    void Promise.all([
      request<LeaderboardSnapshot>("/v1/leaderboards?limit=50"),
      request<{ achievements: PlayerAchievement[] }>("/v1/achievements/me"),
    ])
      .then(([leaderboard, personal]) => {
        if (!active) return;
        setSnapshot(leaderboard);
        setAchievements(personal.achievements);
        loadEmails(leaderboard.entries, () => active);
      })
      .catch((cause: unknown) => {
        if (active) setError(errorText(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [request, loadEmails]);

  const showMore = () => {
    if (!snapshot || loadingMore) return;
    setLoadingMore(true);
    void request<LeaderboardSnapshot>(
      `/v1/leaderboards?limit=50&offset=${snapshot.entries.length}`,
    )
      .then((page) => {
        setSnapshot((current) =>
          current
            ? {
                ...current,
                ...(page.total === undefined ? {} : { total: page.total }),
                entries: [...current.entries, ...page.entries],
              }
            : page,
        );
        loadEmails(page.entries, () => true);
      })
      .catch((cause: unknown) => setError(errorText(cause)))
      .finally(() => setLoadingMore(false));
  };

  return (
    <section className="fb-page">
      <p className="fb-eyebrow">Fair play standings</p>
      <h1 className="fb-page-title">Hall of Fame</h1>
      <LeaderboardPanel
        snapshot={snapshot}
        achievements={achievements}
        loading={loading}
        error={error}
        emails={emails}
        emailNote={emailNote}
        onMore={showMore}
        loadingMore={loadingMore}
      />
    </section>
  );
}

export function ObservatoryScreen({
  controller,
}: {
  controller: SessionController;
}) {
  const request = useAuthenticatedRequest(controller);
  const loadFeed = useCallback(
    (query: FeedQuery) => fetchCommunityFeed(request, query),
    [request],
  );
  const loadTransaction = useCallback(
    (hash: string) => fetchCommunityTransaction(request, hash),
    [request],
  );

  return (
    <section className="fb-page">
      <p className="fb-eyebrow">Polygon Amoy transparency</p>
      <h1 className="fb-page-title">Transaction Observatory</h1>
      <ObservatoryPanel loadFeed={loadFeed} loadTransaction={loadTransaction} />
    </section>
  );
}
