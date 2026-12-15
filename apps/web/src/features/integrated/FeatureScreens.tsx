import { useEffect, useMemo, useState } from "react";
import type {
  LeaderboardSnapshot,
  NormalizedChainTransaction,
  Page,
  PlayerAchievement,
  PublicObservatoryTransaction,
  ResourceBalance,
  TreeContributionRequest,
  TreeState,
} from "@frostbound/contracts";
import type { SessionController } from "../../session/sessionController.js";
import { createAuthenticatedApiRequest } from "../../lib/api.js";
import { createActivitiesApi } from "../activities/api.js";
import { LeaderboardPanel } from "../leaderboard/LeaderboardPanel.js";
import { ObservatoryPanel } from "../observatory/ObservatoryPanel.js";
import type { ObservatoryDetail } from "../observatory/api.js";
import { TreePanel } from "../tree/TreePanel.js";

function errorText(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "The request could not be completed.";
}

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
    ])
      .then(([tree, activityList]) => {
        if (!active) return;
        setTreeState(tree);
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([
      request<LeaderboardSnapshot>("/v1/leaderboards?limit=25"),
      request<{ achievements: PlayerAchievement[] }>("/v1/achievements/me"),
    ])
      .then(([leaderboard, personal]) => {
        if (!active) return;
        setSnapshot(leaderboard);
        setAchievements(personal.achievements);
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
  }, [request]);

  return (
    <section className="fb-page">
      <p className="fb-eyebrow">Fair play standings</p>
      <h1 className="fb-page-title">Hall of Fame</h1>
      <LeaderboardPanel
        snapshot={snapshot}
        achievements={achievements}
        loading={loading}
        error={error}
      />
    </section>
  );
}

export function ObservatoryScreen({
  controller,
  chainIndexerEnabled,
}: {
  controller: SessionController;
  chainIndexerEnabled: boolean;
}) {
  const request = useAuthenticatedRequest(controller);
  const [publicFeed, setPublicFeed] = useState<PublicObservatoryTransaction[]>(
    [],
  );
  const [myTransactions, setMyTransactions] = useState<
    NormalizedChainTransaction[]
  >([]);
  const [selectedDetail, setSelectedDetail] =
    useState<ObservatoryDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([
      request<Page<PublicObservatoryTransaction>>("/v1/observatory/feed"),
      request<Page<NormalizedChainTransaction>>("/v1/observatory/me"),
    ])
      .then(([feed, mine]) => {
        if (!active) return;
        setPublicFeed(feed.items);
        setMyTransactions(mine.items);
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
  }, [request]);

  async function selectTransaction(hash: string) {
    try {
      setSelectedDetail(
        await request<ObservatoryDetail>(
          `/v1/observatory/transactions/${encodeURIComponent(hash)}`,
        ),
      );
    } catch (cause) {
      setError(errorText(cause));
    }
  }

  return (
    <section className="fb-page">
      <p className="fb-eyebrow">Polygon Amoy transparency</p>
      <h1 className="fb-page-title">Transaction Observatory</h1>
      {!chainIndexerEnabled ? (
        <p className="note">
          Live chain indexing is disabled. Local development may show fixture
          transactions; this feed is not evidence of live Amoy activity.
        </p>
      ) : null}
      <ObservatoryPanel
        publicFeed={publicFeed}
        myTransactions={myTransactions}
        selectedDetail={selectedDetail}
        loading={loading}
        error={error}
        onSelectTransaction={selectTransaction}
      />
    </section>
  );
}
