import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CommunityFeed,
  CommunityTransaction,
} from "@frostbound/contracts";
import { polygonScanUrl, type FeedQuery, type StatusFilter } from "./api.js";
import "./observatory.css";

export interface ObservatoryPanelProps {
  /** One page of the public feed. */
  loadFeed: (query: FeedQuery) => Promise<CommunityFeed>;
  /** A fresh copy of one transaction; the list's copy is used if it fails. */
  loadTransaction?:
    ((hash: string) => Promise<CommunityTransaction>) | undefined;
}

const FILTERS: readonly { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "confirmed", label: "Confirmed" },
  { value: "pending", label: "Pending" },
  { value: "failed", label: "Failed" },
];

const STATUS_TEXT = {
  pending: "Pending",
  confirmed: "Confirmed",
  failed: "Failed",
} as const;

const STATUS_HELP = {
  pending: "Sent to Polygon Amoy and waiting for enough confirmations.",
  confirmed: "Included in a block and confirmed on Polygon Amoy.",
  failed: "The transaction did not succeed on Polygon Amoy.",
} as const;

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

const shortHash = (hash: string) => `${hash.slice(0, 8)}…${hash.slice(-6)}`;

/** Adds `next` after `current`, skipping any transaction already listed. */
export function mergeUnique(
  current: readonly CommunityTransaction[],
  next: readonly CommunityTransaction[],
): CommunityTransaction[] {
  const seen = new Set(current.map((tx) => tx.hash));
  return [...current, ...next.filter((tx) => !seen.has(tx.hash))];
}

export function ObservatoryPanel({
  loadFeed,
  loadTransaction,
}: ObservatoryPanelProps) {
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [items, setItems] = useState<CommunityTransaction[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [available, setAvailable] = useState(true);
  const [recording, setRecording] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<CommunityTransaction | null>(null);
  const latest = useRef(0);

  /** Loads the first page; only the newest request may change the screen. */
  const load = useCallback(
    async (status: StatusFilter) => {
      const mine = ++latest.current;
      setLoading(true);
      setError(null);
      try {
        const page = await loadFeed({ status });
        if (mine !== latest.current) return;
        setItems(mergeUnique([], page.items));
        setCursor(page.nextCursor);
        setAvailable(page.available);
        setRecording(page.recording);
      } catch (cause) {
        if (mine !== latest.current) return;
        setError(
          cause instanceof Error && cause.message
            ? cause.message
            : "The blockchain activity could not be read.",
        );
      } finally {
        if (mine === latest.current) setLoading(false);
      }
    },
    [loadFeed],
  );

  useEffect(() => {
    void load(filter);
  }, [load, filter]);

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    const mine = latest.current;
    setLoadingMore(true);
    try {
      const page = await loadFeed({ status: filter, cursor });
      if (mine !== latest.current) return;
      setItems((current) => mergeUnique(current, page.items));
      setCursor(page.nextCursor);
    } catch {
      if (mine === latest.current)
        setError("More activity could not be loaded. Try again.");
    } finally {
      setLoadingMore(false);
    }
  };

  const open = (tx: CommunityTransaction) => {
    setSelected(tx);
    if (loadTransaction)
      void loadTransaction(tx.hash)
        .then((fresh) =>
          setSelected((now) => (now?.hash === fresh.hash ? fresh : now)),
        )
        .catch(() => undefined);
  };

  return (
    <ObservatoryView
      filter={filter}
      items={items}
      cursor={cursor}
      available={available}
      recording={recording}
      loading={loading}
      loadingMore={loadingMore}
      error={error}
      selected={selected}
      onFilter={setFilter}
      onRefresh={() => void load(filter)}
      onMore={() => void loadMore()}
      onOpen={open}
      onBack={() => setSelected(null)}
    />
  );
}

/** What the Observatory shows for a given state; it holds no state itself. */
export interface ObservatoryViewProps {
  filter: StatusFilter;
  items: readonly CommunityTransaction[];
  cursor: string | null;
  available: boolean;
  recording: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  selected: CommunityTransaction | null;
  onFilter: (filter: StatusFilter) => void;
  onRefresh: () => void;
  onMore: () => void;
  onOpen: (tx: CommunityTransaction) => void;
  onBack: () => void;
}

export function ObservatoryView({
  filter,
  items,
  cursor,
  available,
  recording,
  loading,
  loadingMore,
  error,
  selected,
  onFilter,
  onRefresh,
  onMore,
  onOpen,
  onBack,
}: ObservatoryViewProps) {
  return (
    <section className="fb-obs" aria-label="Transaction Observatory">
      <header className="fb-obs__head">
        <p className="fb-obs__kicker">✦ Hilltop observatory ✦</p>
        <h2>Community blockchain activity</h2>
        <p className="fb-obs__scope" data-testid="observatory-purpose">
          Public blockchain activity from the FrostBound community on Polygon
          Amoy (a test network). It shows only what FrostBound itself has
          recorded: purchase receipts, in batches. It is not a complete
          blockchain explorer, and it lists no names, emails or wallets. Your
          own purchases are in Purchase History.
        </p>
      </header>

      {selected ? (
        <TransactionDetail tx={selected} onBack={onBack} />
      ) : (
        <>
          <div className="fb-obs__bar">
            <div
              className="fb-obs__filters"
              role="group"
              aria-label="Filter by status"
            >
              {FILTERS.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={filter === value}
                  onClick={() => onFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="fb-obs__refresh"
              disabled={loading}
              onClick={onRefresh}
            >
              ↻ Refresh
            </button>
          </div>

          {loading && items.length === 0 ? (
            <p className="fb-obs__note" role="status" aria-busy="true">
              Scanning the sky for Polygon Amoy transactions…
            </p>
          ) : error && items.length === 0 ? (
            <p className="fb-obs__note fb-obs__note--bad" role="alert">
              The Observatory cannot read FrostBound&apos;s blockchain activity
              right now. {error}
            </p>
          ) : !available ? (
            <p className="fb-obs__note" role="status">
              Blockchain activity is not connected in this environment, so
              nothing is shown. No sample transactions are displayed as real.
            </p>
          ) : items.length === 0 ? (
            <p className="fb-obs__note" role="status">
              {filter !== "all"
                ? `No ${filter} transactions to show.`
                : recording
                  ? "No transactions have been published yet. The next batch of purchase receipts will appear here."
                  : "No transactions yet. FrostBound is not recording purchase receipts on chain right now."}
            </p>
          ) : (
            <>
              <ol className="fb-obs__list" aria-label="Recent transactions">
                {items.map((tx) => (
                  <li key={tx.hash}>
                    <button
                      type="button"
                      className={`fb-obs__card fb-obs__card--${tx.status}`}
                      onClick={() => onOpen(tx)}
                      aria-label={`${STATUS_TEXT[tx.status]} transaction ${shortHash(tx.hash)}, ${when(tx.submittedAt)}. Open details.`}
                    >
                      <span className="fb-obs__star" aria-hidden="true" />
                      <span className="fb-obs__main">
                        <strong>Purchase receipts</strong>
                        <span>{tx.description}</span>
                        <span className="fb-obs__meta">
                          <time dateTime={tx.submittedAt}>
                            {when(tx.submittedAt)}
                          </time>
                          <code>{shortHash(tx.hash)}</code>
                        </span>
                      </span>
                      <span
                        className={`fb-obs__badge fb-obs__badge--${tx.status}`}
                      >
                        {STATUS_TEXT[tx.status]}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
              {error ? (
                <p className="fb-obs__note fb-obs__note--bad" role="alert">
                  {error}
                </p>
              ) : null}
              {cursor ? (
                <button
                  type="button"
                  className="fb-obs__more"
                  disabled={loadingMore}
                  onClick={onMore}
                >
                  {loadingMore ? "Loading…" : "Load more"}
                </button>
              ) : (
                <p className="fb-obs__end">
                  That is everything recorded so far.
                </p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

function TransactionDetail({
  tx,
  onBack,
}: {
  tx: CommunityTransaction;
  onBack: () => void;
}) {
  const link = polygonScanUrl(tx.hash);
  return (
    <article className="fb-obs__detail" aria-label="Transaction details">
      <button type="button" className="fb-obs__back" onClick={onBack}>
        ← Back to activity
      </button>
      <h3>Purchase receipts</h3>
      <p>{tx.description}</p>
      <p className={`fb-obs__badge fb-obs__badge--${tx.status}`}>
        {STATUS_TEXT[tx.status]}
      </p>
      <p className="fb-obs__help">{STATUS_HELP[tx.status]}</p>
      <dl>
        <dt>Event type</dt>
        <dd>Snowflake purchase receipts</dd>
        <dt>Sent</dt>
        <dd>
          <time dateTime={tx.submittedAt}>{when(tx.submittedAt)}</time>
        </dd>
        {tx.confirmedAt ? (
          <>
            <dt>Confirmed</dt>
            <dd>
              <time dateTime={tx.confirmedAt}>{when(tx.confirmedAt)}</time>
            </dd>
          </>
        ) : null}
        <dt>Block</dt>
        <dd>
          {tx.blockNumber === null ? "Not in a block yet" : tx.blockNumber}
        </dd>
        <dt>Network</dt>
        <dd>{tx.networkName} (chain 80002)</dd>
        <dt>Receipts</dt>
        <dd>
          {tx.purchaseReceipts} purchase
          {tx.refundReceipts > 0 ? `, ${tx.refundReceipts} refund` : ""}
          {tx.purchaseReceipts > 0
            ? `, ${tx.snowflakesRecorded} Snowflakes recorded`
            : ""}
        </dd>
        <dt>Transaction hash</dt>
        <dd>
          <code className="fb-obs__hash">{tx.hash}</code>
        </dd>
      </dl>
      {link ? (
        <a
          className="fb-obs__scan"
          href={link}
          target="_blank"
          rel="noopener noreferrer"
        >
          View on PolygonScan
        </a>
      ) : null}
    </article>
  );
}
