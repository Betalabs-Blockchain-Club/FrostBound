import { useEffect, useMemo, useRef, useState } from "react";
import type {
  AuthoritativePurchaseQuote,
  LeaderboardSnapshot,
  MarketCatalogueItem,
  NormalizedChainTransaction,
  Page,
  PlayerAchievement,
  PublicObservatoryTransaction,
  ResourceBalance,
  SiweNonceResponse,
  SponsoredPurchaseTransaction,
  TreeContributionRequest,
  TreeState,
  WalletBindingStatus,
} from "@frostbound/contracts";
import type { SessionController } from "../../session/sessionController.js";
import { createAuthenticatedApiRequest } from "../../lib/api.js";
import { createActivitiesApi } from "../activities/api.js";
import { LeaderboardPanel } from "../leaderboard/LeaderboardPanel.js";
import { MarketPanel } from "../market/MarketPanel.js";
import { ObservatoryPanel } from "../observatory/ObservatoryPanel.js";
import type { ObservatoryDetail } from "../observatory/api.js";
import { TreePanel } from "../tree/TreePanel.js";
import {
  connectInjectedWallet,
  signSiweChallenge,
  switchToPolygonAmoy,
  type WalletConnectorSession,
} from "../wallet/connector.js";
import { WalletSetupPanel } from "../wallet/WalletSetupPanel.js";
import { useEmbeddedWallet } from "../wallet/EmbeddedWalletContext.js";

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

interface CatalogueResponse {
  items: MarketCatalogueItem[];
  playMoneyRateWei: string;
  chainId: number;
  pricingNote: string;
  purchaseEnabled: boolean;
}

export function MarketScreen({
  controller,
  sponsoredGasEnabled,
  purchasesEnabled,
}: {
  controller: SessionController;
  sponsoredGasEnabled: boolean;
  purchasesEnabled: boolean;
}) {
  const request = useAuthenticatedRequest(controller);
  const embeddedWallet = useEmbeddedWallet();
  const [items, setItems] = useState<MarketCatalogueItem[]>([]);
  const [purchaseEnabled, setPurchaseEnabled] = useState(false);
  const [walletVerified, setWalletVerified] = useState(false);
  const [confirmingPurchase, setConfirmingPurchase] = useState(false);
  const confirmingPurchaseRef = useRef(false);
  const [activeQuote, setActiveQuote] =
    useState<AuthoritativePurchaseQuote | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([
      request<CatalogueResponse>("/v1/catalogue"),
      request<WalletBindingStatus>("/v1/wallet/status"),
    ])
      .then(([catalogue, wallet]) => {
        if (!active) return;
        setItems(catalogue.items);
        setPurchaseEnabled(catalogue.purchaseEnabled && purchasesEnabled);
        setWalletVerified(wallet.verified);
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
  }, [purchasesEnabled, request]);

  async function selectQuote(itemId: string) {
    setError(null);
    try {
      setActiveQuote(
        await request<AuthoritativePurchaseQuote>("/v1/purchase-quotes", {
          method: "POST",
          body: JSON.stringify({ itemId }),
        }),
      );
    } catch (cause) {
      setError(errorText(cause));
    }
  }

  async function confirmPurchase(quote: AuthoritativePurchaseQuote) {
    if (confirmingPurchaseRef.current) return;
    confirmingPurchaseRef.current = true;
    setConfirmingPurchase(true);
    setError(null);
    try {
      const intent = await request<SponsoredPurchaseTransaction>(
        "/v1/wallet/sponsored-purchase",
        {
          method: "POST",
          body: JSON.stringify({ quoteId: quote.id }),
        },
      );
      const transactionHash = await embeddedWallet.sponsorPurchase(
        intent,
        quote,
      );
      setActiveQuote(null);
      await request("/v1/purchases/submit-hash", {
        method: "POST",
        body: JSON.stringify({ quoteId: quote.id, transactionHash }),
      });
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      confirmingPurchaseRef.current = false;
      setConfirmingPurchase(false);
    }
  }

  return (
    <section className="fb-page">
      <p className="fb-eyebrow">Seasonal catalogue</p>
      <h1 className="fb-page-title">Village Market</h1>
      <MarketPanel
        items={items}
        activeQuote={activeQuote}
        loading={loading}
        error={error}
        walletVerified={
          walletVerified ||
          Boolean(embeddedWallet.address && !embeddedWallet.loading)
        }
        purchaseEnabled={purchaseEnabled}
        onSelectQuote={selectQuote}
        {...(sponsoredGasEnabled &&
        embeddedWallet.source === "embedded" &&
        embeddedWallet.address
          ? { onConfirmPurchase: confirmPurchase }
          : {})}
        gasSponsorshipAvailable={
          sponsoredGasEnabled &&
          embeddedWallet.source === "embedded" &&
          Boolean(embeddedWallet.address)
        }
        confirmingPurchase={confirmingPurchase}
      />
      {!purchaseEnabled && !loading ? (
        <p className="note">
          Purchases remain disabled until the payment router has been deployed
          and verified on Polygon Amoy.
        </p>
      ) : null}
      {purchaseEnabled &&
      sponsoredGasEnabled &&
      embeddedWallet.source !== "embedded" ? (
        <p className="note" role="status">
          Sponsored purchases require your verified embedded wallet. Wallet
          setup is optional for all other village activities.
        </p>
      ) : null}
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

export function WalletScreen({
  controller,
}: {
  controller: SessionController;
}) {
  const request = useAuthenticatedRequest(controller);
  const embeddedWallet = useEmbeddedWallet();
  const [status, setStatus] = useState<WalletBindingStatus | null>(null);
  const [wallet, setWallet] = useState<WalletConnectorSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void request<WalletBindingStatus>("/v1/wallet/status")
      .then((result) => {
        if (active) setStatus(result);
      })
      .catch((cause: unknown) => {
        if (active) setError(errorText(cause));
      });
    return () => {
      active = false;
    };
  }, [request]);

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function connect() {
    setWallet(await connectInjectedWallet());
  }

  async function switchChain() {
    await switchToPolygonAmoy();
    setWallet(await connectInjectedWallet());
  }

  async function verifyOwnership() {
    if (!wallet) return;
    const challenge = await request<SiweNonceResponse>(
      "/v1/wallet/siwe/nonce",
      {
        method: "POST",
        body: JSON.stringify({ address: wallet.address }),
      },
    );
    const signature = await signSiweChallenge(
      wallet.address,
      challenge.message,
    );
    const verified = await request<WalletBindingStatus>(
      "/v1/wallet/siwe/verify",
      {
        method: "POST",
        body: JSON.stringify({ message: challenge.message, signature }),
      },
    );
    setStatus(verified);
  }

  return (
    <section className="fb-page">
      <p className="fb-eyebrow">Optional Polygon Amoy setup</p>
      <h1 className="fb-page-title">Wallet &amp; ownership verification</h1>
      <EmbeddedWalletSummary wallet={embeddedWallet} />
      <WalletSetupPanel
        status={status}
        connectedAddress={wallet?.address ?? null}
        connectedChainId={wallet?.chainId ?? null}
        busy={busy}
        error={error}
        onConnect={() => perform(connect)}
        onSwitchToAmoy={() => perform(switchChain)}
        onVerifySiwe={() => perform(verifyOwnership)}
      />
    </section>
  );
}

function EmbeddedWalletSummary({
  wallet,
}: {
  wallet: ReturnType<typeof useEmbeddedWallet>;
}) {
  return (
    <section className="fb-card" aria-label="FROSTBOUND embedded wallet">
      <header className="fb-card-header">
        <div>
          <p className="eyebrow">Automatic student wallet</p>
          <h2>Polygon Amoy (80002)</h2>
        </div>
        <span className="fb-badge">
          {wallet.configured ? "Embedded wallet" : "Not configured"}
        </span>
      </header>
      <p className="note">
        College-email OTP remains the only required sign-in. Your embedded
        wallet is linked after eligible sign-in; MetaMask remains optional.
      </p>
      {wallet.loading ? (
        <p role="status">Checking your verified wallet…</p>
      ) : null}
      {wallet.address ? (
        <dl>
          <dt className="note">Wallet address</dt>
          <dd className="fb-tabular" style={{ overflowWrap: "anywhere" }}>
            {wallet.address}
          </dd>
          <dt className="note">POL balance</dt>
          <dd className="fb-tabular">
            {wallet.balance === null ? "Loading…" : `${wallet.balance} POL`}
          </dd>
        </dl>
      ) : wallet.configured && !wallet.loading ? (
        <p className="note" role="status">
          Your eligible account is being connected to its embedded wallet.
        </p>
      ) : null}
      {wallet.error ? (
        <p role="alert" className="fb-error">
          {wallet.error}
        </p>
      ) : null}
      {wallet.balanceError ? (
        <p role="alert" className="fb-error">
          POL balance could not be refreshed: {wallet.balanceError}
        </p>
      ) : null}
    </section>
  );
}
