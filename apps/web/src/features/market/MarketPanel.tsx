import {
  formatWeiAsPol,
  type AuthoritativePurchaseQuote,
  type MarketCatalogueItem,
} from "@frostbound/contracts";

export interface MarketPanelProps {
  items: readonly MarketCatalogueItem[];
  activeQuote: AuthoritativePurchaseQuote | null;
  loading?: boolean;
  error?: string | null;
  walletVerified?: boolean;
  onSelectQuote?: (itemId: string) => Promise<void> | void;
  onConfirmPurchase?: (
    quote: AuthoritativePurchaseQuote,
  ) => Promise<void> | void;
}

function shortenAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function MarketPanel({
  items,
  activeQuote,
  loading = false,
  error = null,
  walletVerified = false,
  onSelectQuote,
  onConfirmPurchase,
}: MarketPanelProps) {
  if (loading) {
    return (
      <section className="fb-card" aria-busy="true" aria-label="Village Market">
        <h2>Village Market</h2>
        <p className="note">Loading seasonal catalogue...</p>
      </section>
    );
  }

  return (
    <section className="fb-card" aria-label="Village Market">
      <header className="fb-card-header">
        <div>
          <p className="eyebrow">Optional Cosmetics (0 Leaderboard Points)</p>
          <h2>Village Market</h2>
        </div>
        <span className="fb-badge">1 Play Money = 0.005 POL</span>
      </header>

      <p className="note">
        Prices are stored as integer wei on the server. Paid decorations award 0
        leaderboard points and are never required to play.
      </p>

      {error ? (
        <p role="alert" className="fb-error">
          {error}
        </p>
      ) : null}

      <div className="fb-stat-row">
        {items.map((item) => (
          <article key={item.id} className="fb-card">
            <h3>{item.name}</h3>
            <p className="note">{item.description}</p>
            <p className="fb-tabular">
              <strong>{item.playMoneyPrice} Play Money</strong> (
              {formatWeiAsPol(item.priceWei)} POL)
            </p>
            <p className="note">Leaderboard points: 0</p>
            <button
              type="button"
              className="fb-btn-primary"
              disabled={!item.enabled || !walletVerified || !onSelectQuote}
              onClick={() => void onSelectQuote?.(item.id)}
            >
              {walletVerified ? "Request Quote" : "Verify Wallet to Quote"}
            </button>
          </article>
        ))}
      </div>

      {activeQuote ? (
        <aside className="fb-card" aria-label="Purchase Review">
          <h3>Purchase Review (Polygon Amoy 80002)</h3>
          <dl>
            <dt className="note">Item Price</dt>
            <dd className="fb-tabular">
              {activeQuote.playMoneyPrice} Play Money (
              {formatWeiAsPol(activeQuote.amountWei)} POL)
            </dd>
            <dt className="note">Estimated Network Gas (Separate)</dt>
            <dd className="fb-tabular">
              ~{formatWeiAsPol(activeQuote.estimatedGasWei)} POL (paid to
              Polygon Amoy validators, not the event wallet; estimate is not a
              guaranteed fee)
            </dd>
            <dt className="note">Event Recipient</dt>
            <dd className="fb-tabular" title={activeQuote.recipientAddress}>
              {shortenAddress(activeQuote.recipientAddress)}
            </dd>
            <dt className="note">Opaque Purchase Reference</dt>
            <dd className="fb-tabular">{activeQuote.paymentReference}</dd>
            <dt className="note">Quote Expires</dt>
            <dd className="fb-tabular">{activeQuote.expiresAt}</dd>
          </dl>
          <p className="note">
            You authorize this transaction directly in your wallet. Item
            fulfillment occurs only after backend on-chain verification.
          </p>
          <button
            type="button"
            className="fb-btn-primary"
            disabled={activeQuote.status !== "open" || !onConfirmPurchase}
            onClick={() => void onConfirmPurchase?.(activeQuote)}
          >
            Authorize Payment in Wallet
          </button>
        </aside>
      ) : null}
    </section>
  );
}
