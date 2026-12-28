import { COMMUNITY_STAGE_RULES } from "@frostbound/contracts";
import { useState, type FormEvent } from "react";
import {
  TREE_ELIGIBLE_RESOURCES,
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
  onContribute?: (request: TreeContributionRequest) => Promise<void> | void;
}

const RESOURCE_LABELS: Record<TreeEligibleResource, string> = {
  snowflakes: "Snowflakes",
};

export function TreePanel({
  treeState,
  balances,
  loading = false,
  error = null,
  submitting = false,
  onContribute,
}: TreePanelProps) {
  const [resource, setResource] = useState<TreeEligibleResource>("snowflakes");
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

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!onContribute) return;
    setLocalMessage(null);
    const idempotencyKey = `tree_${resource}_${Date.now()}`;
    await onContribute({ resource, quantity, idempotencyKey });
    setLocalMessage("Offering submitted for server verification.");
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

      <form className="fb-form" onSubmit={(e) => void handleSubmit(e)}>
        <label htmlFor="tree-resource-select">
          Free resource to offer
          <select
            id="tree-resource-select"
            value={resource}
            onChange={(e) =>
              setResource(e.target.value as TreeEligibleResource)
            }
          >
            {TREE_ELIGIBLE_RESOURCES.map((res) => {
              const qty =
                balances.find((item) => item.resource === res)?.quantity ?? 0;
              return (
                <option key={res} value={res}>
                  {RESOURCE_LABELS[res]} ({qty} available)
                </option>
              );
            })}
          </select>
        </label>

        <label htmlFor="tree-quantity-input">
          Quantity
          <input
            id="tree-quantity-input"
            type="number"
            min={1}
            max={Math.max(1, availableQty)}
            value={quantity}
            onChange={(e) =>
              setQuantity(Math.max(1, Number(e.target.value) || 1))
            }
          />
        </label>

        <button
          type="submit"
          className="fb-btn-primary"
          disabled={submitting || availableQty < quantity || !onContribute}
        >
          {submitting ? "Contributing..." : "Contribute to Tree"}
        </button>
      </form>

      <p className="note">
        The stage follows the players' levels. Offerings are gifts to the tree
        and do not raise a level.
      </p>
      {localMessage ? <p className="note">{localMessage}</p> : null}
    </section>
  );
}
