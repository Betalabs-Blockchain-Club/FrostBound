import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  formatPolEquivalent,
  POL_EQUIVALENT_LABEL,
  type PurchasePreview,
} from "@frostbound/contracts";
import "./checkout.css";

// The shops' product pictures, by item id. Items without one get an icon.
const PICTURES = import.meta.glob<string>("../shops/images/*.png", {
  eager: true,
  import: "default",
});
export const itemPicture = (id: string) =>
  PICTURES[`../shops/images/${id}.png`];

/** Proof that the player confirmed, carrying the prices they were shown. */
export interface PurchaseApproval {
  priceOf(itemId: string): number;
}

export function PurchaseSummary({ preview }: { preview: PurchasePreview }) {
  return (
    <>
      <ul className="fb-checkout__items">
        {preview.items.map((item) => (
          <li key={item.id}>
            {itemPicture(item.id) ? (
              <img
                className="fb-checkout__thumb"
                src={itemPicture(item.id)}
                alt=""
              />
            ) : (
              <span className="fb-checkout__thumb" aria-hidden="true">
                🎁
              </span>
            )}
            <span>{item.name}</span>
            <b>{item.price} ❄</b>
          </li>
        ))}
      </ul>
      <dl>
        <dt>Your Snowflakes</dt>
        <dd>{preview.balance} ❄</dd>
        <dt>This purchase</dt>
        <dd>−{preview.total} ❄</dd>
        <dt>Left afterwards</dt>
        <dd>
          <b>{preview.remaining} ❄</b>
        </dd>
        <dt>{POL_EQUIVALENT_LABEL}</dt>
        <dd data-testid="pol-equivalent">
          {formatPolEquivalent(preview.total)}
        </dd>
      </dl>

      {preview.onChainReceipt && (
        <section aria-label="Blockchain receipt">
          <h3>
            <span className="fb-checkout__chain" aria-hidden="true" /> Public
            receipt
          </h3>
          <p role="note">
            You pay in Snowflakes only; no wallet or POL is involved. A public
            receipt with no personal information is recorded on Polygon Amoy
            once the village team publishes it. It shows as Pending in Purchase
            History until it is confirmed.
          </p>
        </section>
      )}
    </>
  );
}

function Dialog(props: {
  load: () => Promise<PurchasePreview>;
  done: (approval: PurchaseApproval | null) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [preview, setPreview] = useState<PurchasePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
    props.load().then(
      (next) =>
        next?.items
          ? setPreview(next)
          : setError("This purchase could not be priced."),
      (cause: unknown) =>
        setError(
          cause instanceof Error
            ? cause.message
            : "This purchase could not be priced.",
        ),
    );
  }, []);
  const tooDear = preview !== null && preview.remaining < 0;
  return (
    <dialog
      ref={ref}
      className="fb-checkout"
      aria-label="Confirm your purchase"
      onClose={() => props.done(null)}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <h2>Confirm your purchase</h2>
      {error && <p role="alert">{error}</p>}
      {!preview && !error && <p role="status">Checking the price…</p>}
      {preview && <PurchaseSummary preview={preview} />}
      {tooDear && <p role="alert">You don't have enough Snowflakes.</p>}
      <div className="fb-checkout__actions">
        <button type="button" onClick={() => props.done(null)}>
          Cancel
        </button>
        <button
          type="button"
          className="is-primary"
          disabled={!preview || tooDear}
          onClick={(event) => {
            event.currentTarget.disabled = true;
            const prices = new Map(
              preview!.items.map((i) => [i.id, i.price] as const),
            );
            props.done({ priceOf: (id) => prices.get(id)! });
          }}
        >
          Confirm Purchase
        </button>
      </div>
    </dialog>
  );
}

let open = false;

/** Shows the popup; resolves null if the player backs out. One at a time. */
export function confirmPurchase(
  api: { previewPurchase(itemIds: string[]): Promise<PurchasePreview> },
  itemIds: string[],
): Promise<PurchaseApproval | null> {
  if (open) return Promise.resolve(null);
  open = true;
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  return new Promise((resolve) => {
    let settled = false;
    const done = (approval: PurchaseApproval | null) => {
      if (settled) return;
      settled = true;
      open = false;
      queueMicrotask(() => {
        root.unmount();
        host.remove();
      });
      resolve(approval);
    };
    root.render(
      <Dialog load={() => api.previewPurchase(itemIds)} done={done} />,
    );
  });
}
