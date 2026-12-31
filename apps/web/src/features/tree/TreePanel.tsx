import {
  COMMUNITY_STAGE_RULES,
  MAX_TREE_GIFT,
  type TreeDonors,
} from "@frostbound/contracts";
import { useState, type FormEvent } from "react";
import {
  type ResourceBalance,
  type TreeContributionRequest,
  type TreeEligibleResource,
  type TreeState,
} from "@frostbound/contracts";

export interface TreePanelProps {
  treeState: TreeState | null;
  balances: readonly ResourceBalance[];
  loading?: boolean;
  error?: string | null;
  submitting?: boolean;
  /** Top donors to the tree; null while loading or if it could not load. */
  donors?: TreeDonors | null;
  onContribute?: (request: TreeContributionRequest) => Promise<void> | void;
}

export function TreePanel({
  treeState,
  balances,
  loading = false,
  error = null,
  submitting = false,
  donors = null,
  onContribute,
}: TreePanelProps) {
  const [confirming, setConfirming] = useState(false);
  const resource: TreeEligibleResource = "snowflakes";
  const [quantity, setQuantity] = useState<number>(1);
  const [localMessage, setLocalMessage] = useState<string | null>(null);

  if (loading) {
    return (
      <section
        className="fb-card"
        aria-busy="true"
        aria-label="Common Christmas Tree"
      >
        <h2>Common Christmas Tree</h2>
        <p className="note">Loading community milestones...</p>
      </section>
    );
  }

  if (error) {
    return (
      <section
        className="fb-card"
        role="alert"
        aria-label="Common Christmas Tree"
      >
        <h2>Common Christmas Tree</h2>
        <p className="fb-error">{error}</p>
      </section>
    );
  }

  if (!treeState) {
    return (
      <section className="fb-card" aria-label="Common Christmas Tree">
        <h2>Common Christmas Tree</h2>
        <p className="note">Tree milestone data is not available yet.</p>
      </section>
    );
  }

  const availableQty =
    balances.find((item) => item.resource === resource)?.quantity ?? 0;

  const gift = Math.min(Math.max(1, quantity), MAX_TREE_GIFT);
  const canGive = !submitting && availableQty >= gift && !!onContribute;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (canGive) setConfirming(true);
  }

  async function give() {
    if (!onContribute || !canGive) return;
    setLocalMessage(null);
    setConfirming(false);
    const idempotencyKey = `tree_${resource}_${Date.now()}`;
    await onContribute({ resource, quantity: gift, idempotencyKey });
    setQuantity(1);
    setLocalMessage(
      `Thank you! You gave ${gift.toLocaleString()} Snowflakes to the village.`,
    );
  }

  return (
    <section className="fb-card" aria-label="Common Christmas Tree">
      <header className="fb-card-header">
        <div>
          <p className="eyebrow">Community Progression</p>
          <h2>Common Christmas Tree</h2>
        </div>
        <span className="fb-badge" data-stage={treeState.visualStateId}>
          Stage {treeState.currentStage} · {treeState.visualStateId}
        </span>
      </header>

      <div className="fb-stat-row">
        <div>
          <span className="note">Eligible players</span>
          <strong className="fb-tabular">{treeState.eligiblePlayers}</strong>
        </div>
        <div>
          <span className="note">Average level</span>
          <strong className="fb-tabular">{treeState.averageLevel}</strong>
        </div>
        <div>
          <span className="note">Village stage</span>
          <strong>
            {COMMUNITY_STAGE_RULES.stages[treeState.currentStage - 1]?.name}
          </strong>
        </div>
        <div>
          <span className="note">Village Snowflakes spent</span>
          <strong className="fb-tabular">
            {treeState.communityLevel.toLocaleString()}
            {treeState.nextStageAt !== null &&
              ` / ${treeState.nextStageAt.toLocaleString()}`}
          </strong>
        </div>
        <div>
          <span className="note">Total Offerings</span>
          <strong className="fb-tabular">
            {treeState.totalContributionsCount}
          </strong>
        </div>
        {treeState.nextMilestone ? (
          <div>
            <span className="note">Next Milestone</span>
            <strong className="fb-tabular">
              {treeState.nextMilestone.title} (community level{" "}
              {treeState.nextMilestone.thresholdPoints})
            </strong>
          </div>
        ) : (
          <div>
            <span className="note">Status</span>
            <strong>All milestones lit</strong>
          </div>
        )}
      </div>

      <ol className="fb-milestone-list">
        {treeState.milestones.map((milestone) => (
          <li
            key={milestone.id}
            className={
              milestone.unlocked
                ? "fb-milestone fb-milestone-unlocked"
                : "fb-milestone"
            }
          >
            <span>
              <strong>{milestone.title}</strong> ({milestone.visualStateId})
            </span>
            <span className="fb-tabular">
              {milestone.thresholdPoints.toLocaleString()} Snowflakes ·{" "}
              {milestone.unlocked ? "Unlocked" : "Locked"}
            </span>
          </li>
        ))}
      </ol>

      <form
        className="fb-form fb-dump"
        aria-label="Give Snowflakes to the village"
        onSubmit={handleSubmit}
      >
        <h3>Give Snowflakes to the village</h3>
        <p className="note">
          You have{" "}
          <strong className="fb-tabular">
            {availableQty.toLocaleString()}
          </strong>{" "}
          Snowflakes. Whatever you give is spent for good and counts toward the
          village stage and your level.
        </p>
        <div className="fb-dump__quick" role="group" aria-label="Quick amounts">
          {[10, 50, 100].map((amount) => (
            <button
              key={amount}
              type="button"
              className="fb-btn-secondary"
              disabled={availableQty < amount}
              onClick={() => {
                setConfirming(false);
                setQuantity(amount);
              }}
            >
              {amount}
            </button>
          ))}
          <button
            type="button"
            className="fb-btn-secondary"
            disabled={availableQty < 1}
            onClick={() => {
              setConfirming(false);
              setQuantity(Math.min(availableQty, MAX_TREE_GIFT));
            }}
          >
            All
          </button>
        </div>

        <label htmlFor="tree-quantity-input">
          Amount
          <input
            id="tree-quantity-input"
            type="number"
            inputMode="numeric"
            min={1}
            max={Math.min(Math.max(1, availableQty), MAX_TREE_GIFT)}
            value={quantity}
            onChange={(e) => {
              setConfirming(false);
              setQuantity(Math.max(1, Math.floor(Number(e.target.value)) || 1));
            }}
          />
        </label>
        {availableQty < gift ? (
          <p className="fb-error" role="alert">
            You only have {availableQty.toLocaleString()} Snowflakes.
          </p>
        ) : null}

        {confirming ? (
          <div
            className="fb-dump__confirm"
            role="alertdialog"
            aria-label="Confirm gift"
          >
            <p>
              Give <strong>{gift.toLocaleString()}</strong> Snowflakes to the
              village? They will not come back.
            </p>
            <button
              type="button"
              className="fb-btn-primary"
              disabled={!canGive}
              onClick={() => void give()}
            >
              {submitting ? "Giving..." : `Yes, give ${gift.toLocaleString()}`}
            </button>
            <button
              type="button"
              className="fb-btn-secondary"
              onClick={() => setConfirming(false)}
            >
              Keep them
            </button>
          </div>
        ) : (
          <button type="submit" className="fb-btn-primary" disabled={!canGive}>
            Give to the village
          </button>
        )}
      </form>

      {donors ? (
        <div className="fb-dump__board">
          <h3>Top donors</h3>
          {donors.donors.length === 0 ? (
            <p className="note">Nobody has given yet. Be the first!</p>
          ) : (
            <ol>
              {donors.donors.map((donor) => (
                <li
                  key={donor.rank}
                  className={donor.isYou ? "fb-dump__you" : undefined}
                >
                  <span>
                    {donor.rank}. {donor.displayNameOrAlias}
                    {donor.isYou ? " (you)" : ""}
                  </span>
                  <span className="fb-tabular">
                    {donor.total.toLocaleString()}
                  </span>
                </li>
              ))}
            </ol>
          )}
          <p className="note">
            You have given{" "}
            <strong className="fb-tabular">
              {donors.you.total.toLocaleString()}
            </strong>
            {donors.you.rank ? ` (place ${donors.you.rank})` : ""}. The village
            has received{" "}
            <strong className="fb-tabular">
              {donors.villageTotal.toLocaleString()}
            </strong>{" "}
            in all.
          </p>
        </div>
      ) : null}

      {localMessage ? <p className="note">{localMessage}</p> : null}
    </section>
  );
}
