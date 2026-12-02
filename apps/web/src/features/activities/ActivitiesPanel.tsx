import type {
  ActivityWithStatus,
  QuestProgress,
  ResourceBalance,
} from "@frostbound/contracts";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ResourcePill,
  type BadgeTone,
} from "../../components/ui/index.js";
import type { ActivityList, TodayQuests } from "./api.js";
import type { RewardNotice } from "./activitiesStore.js";
import { formatRewards, orderedBalances, resourceInfo } from "./resources.js";
import "./activities.css";

const STATUS: Record<
  ActivityWithStatus["status"],
  { label: string; tone: BadgeTone }
> = {
  available: { label: "Available", tone: "accent" },
  completed: { label: "Completed", tone: "success" },
  capped: { label: "Daily limit reached", tone: "warning" },
  unavailable: { label: "Unavailable", tone: "neutral" },
};

function formatResetTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * The player's free, in-game resources. Kept visually separate from POL,
 * which is testnet currency in the player's own wallet and is only used in
 * the Market.
 */
export function ResourceBalances(props: {
  balances: readonly ResourceBalance[];
  totalContributionPoints: number;
}) {
  return (
    <section className="act-resources" aria-labelledby="act-resources-title">
      <div className="act-section-header">
        <h2 id="act-resources-title">Your free resources</h2>
        <Badge tone="success">Free · earned by playing</Badge>
      </div>
      <ul className="act-resource-list">
        {orderedBalances(props.balances).map((balance) => {
          const info = resourceInfo(balance.resource);
          return (
            <li key={balance.resource} title={info.description}>
              <ResourcePill
                icon={info.icon}
                label={info.label}
                value={balance.quantity}
              />
              <span className="act-resource-name" aria-hidden="true">
                {info.label}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="act-points">
        Contribution points: <strong>{props.totalContributionPoints}</strong>
      </p>
      <p className="act-pol-note">
        <Badge>POL</Badge> These resources are not POL. POL is testnet currency
        that lives in your wallet and is only used in the Market. Activities
        never cost or pay POL.
      </p>
    </section>
  );
}

export function ActivityCard(props: {
  entry: ActivityWithStatus;
  busy: boolean;
  disabled: boolean;
  onComplete: (activityId: string) => void;
}) {
  const { activity, status, completionsInWindow, maxCompletionsPerDay } =
    props.entry;
  const look = STATUS[status];
  const isDaily = activity.repeat === "daily";

  return (
    <Card
      className={`act-card act-card--${status}`}
      title={activity.title}
      footer={
        <>
          <Badge tone={look.tone}>{look.label}</Badge>
          {status === "available" ? (
            <Button
              size="sm"
              loading={props.busy}
              disabled={props.disabled}
              onClick={() => props.onComplete(activity.id)}
            >
              {props.busy ? "Completing…" : "Complete"}
            </Button>
          ) : null}
        </>
      }
    >
      <p>{activity.description}</p>
      <dl className="act-meta">
        <div>
          <dt>How</dt>
          <dd>{activity.requirementSummary}</dd>
        </div>
        <div>
          <dt>Reward</dt>
          <dd>{formatRewards(activity.reward.resources)}</dd>
        </div>
        <div>
          <dt>{isDaily ? "Today" : "Progress"}</dt>
          <dd>
            {completionsInWindow} / {maxCompletionsPerDay}
            {isDaily && status !== "unavailable"
              ? ` · resets ${formatResetTime(props.entry.nextResetAt)}`
              : isDaily
                ? ""
                : " · one time"}
          </dd>
        </div>
      </dl>
    </Card>
  );
}

export function QuestCard(props: {
  progress: QuestProgress;
  activityTitles: ReadonlyMap<string, string>;
}) {
  const { quest, progressCount, targetCount, claimedInWindow, claimable } =
    props.progress;
  const done = new Set(props.progress.completedActivityIds);
  const status = claimedInWindow
    ? { label: "Rewarded", tone: "success" as const }
    : claimable
      ? { label: "Ready", tone: "accent" as const }
      : !quest.enabled
        ? { label: "Unavailable", tone: "neutral" as const }
        : { label: "In progress", tone: "neutral" as const };

  return (
    <Card
      className="act-quest"
      title={quest.title}
      footer={
        <>
          <Badge tone={status.tone}>{status.label}</Badge>
          <Badge>{quest.frequency === "daily" ? "Daily" : "Milestone"}</Badge>
        </>
      }
    >
      <p>{quest.description}</p>
      <div className="act-progress">
        <progress
          max={targetCount}
          value={progressCount}
          aria-label={`${quest.title} progress`}
        />
        <span>
          {progressCount} / {targetCount}
        </span>
      </div>
      <ul className="act-checklist">
        {quest.requiredActivityIds.map((id) => (
          <li key={id} className={done.has(id) ? "is-done" : undefined}>
            <span aria-hidden="true">{done.has(id) ? "✓" : "○"}</span>{" "}
            {props.activityTitles.get(id) ?? id}
            <span className="fb-visually-hidden">
              {done.has(id) ? " (done)" : " (not done)"}
            </span>
          </li>
        ))}
      </ul>
      <p className="act-reward">
        Reward: {formatRewards(quest.reward.resources)}
      </p>
    </Card>
  );
}

function NoticeBanner(props: { notice: RewardNotice; onDismiss: () => void }) {
  const { notice } = props;
  return (
    <div className="act-notice" role="status">
      <p>
        {notice.deduplicated ? (
          <>Already recorded: {notice.activityTitle}. No extra reward.</>
        ) : (
          <>
            <strong>{notice.activityTitle}</strong> complete!{" "}
            {formatRewards(notice.rewards)}
            {notice.pointsAwarded > 0
              ? `, +${notice.pointsAwarded} points`
              : ""}
            {notice.questTitles.length > 0
              ? `. Quest complete: ${notice.questTitles.join(", ")}`
              : ""}
          </>
        )}
      </p>
      <Button variant="ghost" size="sm" onClick={props.onDismiss}>
        Dismiss
      </Button>
    </div>
  );
}

export interface ActivitiesPanelProps {
  list: ActivityList;
  quests: TodayQuests;
  completingId?: string | null;
  notice?: RewardNotice | null;
  actionError?: string | null;
  onComplete: (activityId: string) => void;
  onDismissNotice?: () => void;
}

/** Activities, daily quests and free resources (FB-19). Presentational. */
export function ActivitiesPanel(props: ActivitiesPanelProps) {
  const { list, quests } = props;
  const titles = new Map(
    list.activities.map((entry) => [entry.activity.id, entry.activity.title]),
  );

  return (
    <div className="act-panel">
      <ResourceBalances
        balances={list.balances}
        totalContributionPoints={list.totalContributionPoints}
      />

      {props.notice && (
        <NoticeBanner
          notice={props.notice}
          onDismiss={() => props.onDismissNotice?.()}
        />
      )}
      {props.actionError && (
        <p className="act-error" role="alert">
          {props.actionError}
        </p>
      )}

      <section aria-labelledby="act-quests-title">
        <h2 id="act-quests-title">Today's quests</h2>
        {quests.quests.length === 0 ? (
          <EmptyState icon="📜" title="No quests today" />
        ) : (
          <div className="act-grid">
            {quests.quests.map((progress) => (
              <QuestCard
                key={progress.quest.id}
                progress={progress}
                activityTitles={titles}
              />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="act-activities-title">
        <h2 id="act-activities-title">Activities</h2>
        {list.activities.length === 0 ? (
          <EmptyState
            icon="⛄"
            title="No activities yet"
            message="New activities appear here as the event unfolds."
          />
        ) : (
          <div className="act-grid">
            {list.activities.map((entry) => (
              <ActivityCard
                key={entry.activity.id}
                entry={entry}
                busy={props.completingId === entry.activity.id}
                disabled={Boolean(props.completingId)}
                onComplete={props.onComplete}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
