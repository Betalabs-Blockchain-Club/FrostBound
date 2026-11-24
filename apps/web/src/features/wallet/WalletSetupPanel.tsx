import {
  POLYGON_AMOY_CHAIN_ID,
  type WalletBindingStatus,
} from "@frostbound/contracts";

export interface WalletSetupPanelProps {
  status: WalletBindingStatus | null;
  connectedAddress?: string | null;
  connectedChainId?: number | null;
  busy?: boolean;
  error?: string | null;
  onConnect?: () => Promise<void> | void;
  onSwitchToAmoy?: () => Promise<void> | void;
  onVerifySiwe?: () => Promise<void> | void;
}

export function WalletSetupPanel({
  status,
  connectedAddress = null,
  connectedChainId = null,
  busy = false,
  error = null,
  onConnect,
  onSwitchToAmoy,
  onVerifySiwe,
}: WalletSetupPanelProps) {
  const isWrongChain =
    connectedChainId !== null && connectedChainId !== POLYGON_AMOY_CHAIN_ID;

  return (
    <section className="fb-card" aria-label="Optional Wallet & SIWE Setup">
      <header className="fb-card-header">
        <div>
          <p className="eyebrow">Optional Polygon Amoy Setup</p>
          <h2>Wallet &amp; Ownership Verification</h2>
        </div>
        <span className="fb-badge">
          {status?.verified
            ? "Verified (Amoy 80002)"
            : "Optional for Core Game"}
        </span>
      </header>

      <p className="note">
        You can explore the village, decorate your cottage, write in your diary,
        and complete free quests without connecting a wallet.
      </p>

      {status?.verified && status.address ? (
        <div className="fb-stat-row">
          <div>
            <span className="note">Verified Wallet</span>
            <strong className="fb-tabular">{status.address}</strong>
          </div>
          <div>
            <span className="note">Network</span>
            <strong>Polygon Amoy (80002)</strong>
          </div>
        </div>
      ) : null}

      {isWrongChain ? (
        <div role="alert" className="fb-error">
          Wrong network detected (chainId {connectedChainId}). Switch to Polygon
          Amoy (80002) before verifying ownership.
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="fb-error">
          {error}
        </p>
      ) : null}

      <div className="fb-form">
        {!connectedAddress ? (
          <button
            type="button"
            className="fb-btn-primary"
            disabled={busy || !onConnect}
            onClick={() => void onConnect?.()}
          >
            {busy ? "Connecting..." : "Connect Wallet"}
          </button>
        ) : isWrongChain ? (
          <button
            type="button"
            className="fb-btn-primary"
            disabled={busy || !onSwitchToAmoy}
            onClick={() => void onSwitchToAmoy?.()}
          >
            Switch to Polygon Amoy (80002)
          </button>
        ) : !status?.verified ? (
          <button
            type="button"
            className="fb-btn-primary"
            disabled={busy || !onVerifySiwe}
            onClick={() => void onVerifySiwe?.()}
          >
            {busy ? "Verifying..." : "Sign SIWE Ownership Challenge"}
          </button>
        ) : null}
      </div>

      <p className="note">
        Safety check: FROSTBOUND only requests a free SIWE message signature to
        verify wallet ownership. Never enter a seed phrase or private key.
      </p>
    </section>
  );
}
