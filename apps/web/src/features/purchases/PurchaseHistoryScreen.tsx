import { useCallback, useEffect, useState } from "react";
import {
  formatPolEquivalent,
  POL_EQUIVALENT_LABEL,
} from "@frostbound/contracts";
import type {
  OnChainReceipt,
  PurchaseHistory,
  PurchaseHistoryEntry,
  ReceiptStatus,
  ReceiptVerification,
} from "@frostbound/contracts";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../components/ui/index.js";
import type { AuthenticatedApiRequest } from "../../lib/api.js";
import { itemPicture } from "../checkout/confirmPurchase.js";
import "./purchases.css";

const LABEL: Record<ReceiptStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  failed: "Failed",
};
const NOTE: Record<ReceiptStatus, string> = {
  pending:
    "Your Snowflake purchase went through. Its blockchain receipt is still being recorded.",
  confirmed: "Recorded on Polygon Amoy.",
  failed:
    "Your Snowflake purchase went through, but its blockchain receipt could not be recorded. You have not been charged again; it will be tried again.",
};

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

type Verify = (receiptId: string) => Promise<ReceiptVerification>;

function Status({ receipt }: { receipt: OnChainReceipt | null }) {
  return (
    <span className={`fb-receipt__status is-${receipt?.status ?? "none"}`}>
      {receipt ? LABEL[receipt.status] : "Not recorded"}
    </span>
  );
}

function ExternalLink({ href, text }: { href: string; text: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener">
      <code>{text}</code> ↗
    </a>
  );
}

export function ReceiptPanel({
  receipt,
  title,
  verify,
}: {
  receipt: OnChainReceipt;
  title: string;
  verify: Verify;
}) {
  const [check, setCheck] = useState<ReceiptVerification | null>(null);
  const [checking, setChecking] = useState(false);
  const { event } = receipt;
  return (
    <details className="fb-receipt__panel">
      <summary>{title}</summary>
      <p>{NOTE[receipt.status]}</p>
      <dl>
        <dt>Transaction</dt>
        <dd>
          {receipt.transactionHash && receipt.transactionUrl ? (
            <ExternalLink
              href={receipt.transactionUrl}
              text={receipt.transactionHash}
            />
          ) : (
            "Not sent yet"
          )}
        </dd>
        <dt>Contract</dt>
        <dd>
          {receipt.contractAddress && receipt.contractUrl ? (
            <ExternalLink
              href={receipt.contractUrl}
              text={receipt.contractAddress}
            />
          ) : (
            "Not deployed yet"
          )}
        </dd>
        <dt>Purchase reference</dt>
        <dd>
          <code>{event.purchaseId}</code>
        </dd>
        {receipt.blockNumber !== null && (
          <>
            <dt>Block</dt>
            <dd>{receipt.blockNumber}</dd>
          </>
        )}
        {receipt.confirmedAt && (
          <>
            <dt>Confirmed</dt>
            <dd>{when(receipt.confirmedAt)}</dd>
          </>
        )}
      </dl>
      <h4>Event {event.name}</h4>
      <dl>
        {event.refundId && (
          <>
            <dt>refundId</dt>
            <dd>
              <code>{event.refundId}</code>
            </dd>
          </>
        )}
        <dt>purchaseId</dt>
        <dd>
          <code>{event.purchaseId}</code>
        </dd>
        <dt>playerReference</dt>
        <dd>
          <code>{event.playerReference}</code>
        </dd>
        {event.itemReference && (
          <>
            <dt>itemReference</dt>
            <dd>
              <code>{event.itemReference}</code>
            </dd>
          </>
        )}
        <dt>{event.refundId ? "snowflakesRefunded" : "snowflakesSpent"}</dt>
        <dd>{event.snowflakes}</dd>
        <dt>{event.refundId ? "refundedAt" : "purchasedAt"}</dt>
        <dd>{event.at}</dd>
        <dt>schemaVersion</dt>
        <dd>{event.schemaVersion}</dd>
      </dl>
      {receipt.status === "confirmed" && (
        <p>
          <button
            type="button"
            disabled={checking}
            onClick={() => {
              setChecking(true);
              void verify(receipt.receiptId)
                .then(setCheck, () =>
                  setCheck({
                    verified: false,
                    message: "The check could not be run. Try again.",
                    checkedAt: new Date().toISOString(),
                  }),
                )
                .finally(() => setChecking(false));
            }}
          >
            {checking ? "Checking…" : "Verify on chain"}
          </button>
        </p>
      )}
      {check && (
        <p role="status" className={check.verified ? "is-good" : "is-bad"}>
          {check.verified ? "✔ Verified. " : "✘ Not verified. "}
          {check.message}
        </p>
      )}
      <p className="fb-receipt__small">
        A receipt shows what FrostBound recorded and when. It is not a payment:
        only Snowflakes were spent, and FrostBound pays the network fee.
      </p>
    </details>
  );
}

export function PurchaseList({
  entries,
  verify,
}: {
  entries: PurchaseHistoryEntry[];
  verify: Verify;
}) {
  return (
    <ul className="fb-receipt__list">
      {entries.map((entry) => (
        <li key={entry.id}>
          <div className="fb-receipt__head">
            {itemPicture(entry.itemId) ? (
              <img src={itemPicture(entry.itemId)} alt="" />
            ) : (
              <span aria-hidden="true" className="fb-receipt__icon">
                🎁
              </span>
            )}
            <div>
              <h3>{entry.itemName}</h3>
              <p>
                {entry.snowflakes} ❄ · {when(entry.purchasedAt)}
                <br />
                <span
                  className="fb-receipt__small"
                  title={POL_EQUIVALENT_LABEL}
                  data-testid="pol-equivalent"
                >
                  {formatPolEquivalent(entry.snowflakes)}
                </span>
              </p>
            </div>
            <Status receipt={entry.receipt} />
          </div>
          {entry.receipt ? (
            <ReceiptPanel
              receipt={entry.receipt}
              title="Purchase receipt"
              verify={verify}
            />
          ) : (
            <p className="fb-receipt__small">
              Bought before blockchain receipts were switched on.
            </p>
          )}
          {entry.refund && (
            <div className="fb-receipt__refund">
              <div className="fb-receipt__head">
                <p>
                  Refunded {entry.refund.snowflakes} ❄ (
                  {formatPolEquivalent(entry.refund.snowflakes)}) ·{" "}
                  {when(entry.refund.refundedAt)}
                </p>
                <Status receipt={entry.refund.receipt} />
              </div>
              {entry.refund.receipt && (
                <ReceiptPanel
                  receipt={entry.refund.receipt}
                  title="Refund receipt"
                  verify={verify}
                />
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

const waiting = (history: PurchaseHistory) =>
  history.entries.some(
    (e) =>
      e.receipt?.status === "pending" ||
      e.refund?.receipt?.status === "pending",
  );

export function PurchaseHistoryScreen({
  request,
}: {
  request: AuthenticatedApiRequest;
}) {
  const [history, setHistory] = useState<PurchaseHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    void request<PurchaseHistory>("/v1/me/purchases").then(
      (next) => {
        setHistory(next);
        setError(null);
      },
      (cause: unknown) =>
        setError(
          cause instanceof Error
            ? cause.message
            : "Your purchases are unavailable right now.",
        ),
    );
  }, [request]);
  useEffect(load, [load]);
  // A pending receipt usually confirms within a minute.
  useEffect(() => {
    if (!history || !waiting(history)) return;
    const timer = window.setInterval(load, 15_000);
    return () => window.clearInterval(timer);
  }, [history, load]);
  const verify = useCallback(
    (id: string) =>
      request<ReceiptVerification>(`/v1/me/purchases/receipts/${id}/verify`),
    [request],
  );

  if (error && !history) return <ErrorState message={error} onRetry={load} />;
  if (!history) return <LoadingState label="Opening your purchase history…" />;
  return (
    <section className="fb-page fb-receipt" aria-labelledby="purchases-title">
      <p className="fb-eyebrow">Blockchain activity</p>
      <h1 id="purchases-title" className="fb-page-title">
        Purchase History
      </h1>
      <p className="fb-page-description">
        {history.enabled
          ? "Each Snowflake purchase gets its own public receipt on Polygon Amoy."
          : "Blockchain receipts are not switched on yet. Your purchases are listed here as usual."}
      </p>
      <p className="fb-receipt__small" role="note">
        {POL_EQUIVALENT_LABEL} 100,000 ❄ = 1 POL.
      </p>
      {error && (
        <p role="alert" className="fb-inline-error">
          {error}
        </p>
      )}
      <button type="button" onClick={load}>
        Refresh
      </button>
      {history.entries.length === 0 ? (
        <EmptyState
          title="No purchases yet"
          message="Buy something in a village shop and it will appear here."
          icon="🧾"
        />
      ) : (
        <PurchaseList entries={history.entries} verify={verify} />
      )}
    </section>
  );
}
