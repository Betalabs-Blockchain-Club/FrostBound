import { useState } from "react";
import type {
  NormalizedChainTransaction,
  PublicObservatoryTransaction,
} from "@frostbound/contracts";
import type { ObservatoryDetail } from "./api.js";

export interface ObservatoryPanelProps {
  publicFeed: readonly PublicObservatoryTransaction[];
  myTransactions: readonly NormalizedChainTransaction[];
  selectedDetail?: ObservatoryDetail | null;
  loading?: boolean;
  error?: string | null;
  onSelectTransaction?: (hash: string) => Promise<void> | void;
}

function formatWeiInline(wei: string): string {
  const value = BigInt(wei || "0");
  const whole = value / 10n ** 18n;
  const frac = (value % 10n ** 18n).toString().padStart(18, "0").slice(0, 6);
  return `${whole.toString()}.${frac} POL`;
}

export function ObservatoryPanel({
  publicFeed,
  myTransactions,
  selectedDetail = null,
  loading = false,
  error = null,
  onSelectTransaction,
}: ObservatoryPanelProps) {
  const [tab, setTab] = useState<"feed" | "mine">("feed");
  const [purposeFilter, setPurposeFilter] = useState<string>("all");

  if (loading) {
    return (
      <section
        className="fb-card"
        aria-busy="true"
        aria-label="Transaction Observatory"
      >
        <h2>Transaction Observatory</h2>
        <p className="note">Loading Polygon Amoy transactions...</p>
      </section>
    );
  }

  if (error) {
    return (
      <section
        className="fb-card"
        role="alert"
        aria-label="Transaction Observatory"
      >
        <h2>Transaction Observatory</h2>
        <p className="fb-error">{error}</p>
      </section>
    );
  }

  const filteredPublic =
    purposeFilter === "all"
      ? publicFeed
      : publicFeed.filter((item) => item.purpose === purposeFilter);

  const filteredMine =
    purposeFilter === "all"
      ? myTransactions
      : myTransactions.filter((item) => item.purpose === purposeFilter);

  return (
    <section className="fb-card" aria-label="Transaction Observatory">
      <header className="fb-card-header">
        <div>
          <p className="eyebrow">Polygon Amoy (Chain ID 80002)</p>
          <h2>Transaction Observatory</h2>
        </div>
        <div className="fb-form">
          <button
            type="button"
            className="fb-btn-primary"
            aria-pressed={tab === "feed"}
            onClick={() => setTab("feed")}
          >
            Event Feed
          </button>
          <button
            type="button"
            className="fb-btn-primary"
            aria-pressed={tab === "mine"}
            onClick={() => setTab("mine")}
          >
            My Transactions
          </button>
          <label htmlFor="obs-purpose-filter">
            Purpose
            <select
              id="obs-purpose-filter"
              value={purposeFilter}
              onChange={(e) => setPurposeFilter(e.target.value)}
            >
              <option value="all">All</option>
              <option value="allocation">Allocation</option>
              <option value="purchase">Purchase</option>
            </select>
          </label>
        </div>
      </header>

      <p className="note">
        Chain confirmation status reflects Polygon Amoy block state and is
        tracked separately from backend game fulfillment status.
      </p>

      {tab === "feed" ? (
        filteredPublic.length === 0 ? (
          <p className="note">No public chain events indexed yet.</p>
        ) : (
          <table className="fb-table">
            <thead>
              <tr>
                <th>Purpose</th>
                <th>Amount</th>
                <th>Gas Fee</th>
                <th>Chain Status</th>
                <th>Game Fulfillment</th>
                <th>Explorer</th>
              </tr>
            </thead>
            <tbody>
              {filteredPublic.map((tx) => (
                <tr key={tx.hash}>
                  <td>{tx.purpose}</td>
                  <td className="fb-tabular">{formatWeiInline(tx.valueWei)}</td>
                  <td className="fb-tabular">
                    {formatWeiInline(tx.gasFeeWei)}
                  </td>
                  <td>
                    <span className="fb-badge">Chain: {tx.status}</span>
                  </td>
                  <td>
                    <span className="fb-badge">
                      Game: {tx.fulfillmentState}
                    </span>
                  </td>
                  <td>
                    <a
                      href={tx.explorerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      PolygonScan Amoy
                    </a>
                    {onSelectTransaction ? (
                      <>
                        {" "}
                        <button
                          type="button"
                          onClick={() => void onSelectTransaction(tx.hash)}
                        >
                          Details
                        </button>
                      </>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      ) : filteredMine.length === 0 ? (
        <p className="note">
          You have no indexed Polygon Amoy transactions yet.
        </p>
      ) : (
        <table className="fb-table">
          <thead>
            <tr>
              <th>Item / Purpose</th>
              <th>Value</th>
              <th>Gas Fee</th>
              <th>Chain Status</th>
              <th>Game Fulfillment</th>
              <th>Explorer</th>
            </tr>
          </thead>
          <tbody>
            {filteredMine.map((tx) => (
              <tr key={tx.hash}>
                <td>{tx.itemName ?? tx.purpose}</td>
                <td className="fb-tabular">{formatWeiInline(tx.valueWei)}</td>
                <td className="fb-tabular">{formatWeiInline(tx.gasFeeWei)}</td>
                <td>
                  <span className="fb-badge">Chain: {tx.status}</span>
                </td>
                <td>
                  <span className="fb-badge">Game: {tx.fulfillmentState}</span>
                </td>
                <td>
                  <a
                    href={tx.explorerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    PolygonScan Amoy
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {selectedDetail ? (
        <aside className="fb-card" aria-label="Transaction Detail">
          <h3>Transaction Detail</h3>
          <dl>
            <dt className="note">Hash</dt>
            <dd className="fb-tabular">{selectedDetail.hash}</dd>
            <dt className="note">Network</dt>
            <dd>{selectedDetail.networkName}</dd>
            <dt className="note">From / To</dt>
            <dd className="fb-tabular">
              {selectedDetail.from} → {selectedDetail.to}
            </dd>
            <dt className="note">Value</dt>
            <dd className="fb-tabular">
              {formatWeiInline(selectedDetail.valueWei)}
            </dd>
            <dt className="note">Gas Breakdown</dt>
            <dd className="fb-tabular">
              {selectedDetail.gasUsed} gas ×{" "}
              {selectedDetail.effectiveGasPriceWei} wei ={" "}
              {formatWeiInline(selectedDetail.gasFeeWei)}
            </dd>
            <dt className="note">Chain Confirmation</dt>
            <dd>{selectedDetail.status}</dd>
            <dt className="note">Game Fulfillment</dt>
            <dd>{selectedDetail.fulfillmentState}</dd>
          </dl>
          <a
            href={selectedDetail.explorerUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            View on PolygonScan Amoy
          </a>
        </aside>
      ) : null}
    </section>
  );
}
