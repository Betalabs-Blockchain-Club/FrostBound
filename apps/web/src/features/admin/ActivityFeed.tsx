import { useState } from "react";
import {
  groupActivity,
  type ActivityEntry,
  type ActivityGroup,
} from "./activity.js";

const LONG_REASON = 90;

function when(at: string) {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? at : date.toLocaleString();
}

function Reason({ text }: { text: string }) {
  if (!text) return null;
  if (text.length <= LONG_REASON)
    return <p className="fb-activity__reason">“{text}”</p>;
  return (
    <details className="fb-activity__more">
      <summary>Reason</summary>
      <p className="fb-activity__reason">“{text}”</p>
    </details>
  );
}

function Item({ group }: { group: ActivityGroup }) {
  const [first, ...rest] = group.entries as [ActivityEntry, ...ActivityEntry[]];
  return (
    <li className="fb-activity" data-area={group.area.toLowerCase()}>
      <span className="fb-activity__icon" aria-hidden="true">
        {group.icon}
      </span>
      <div className="fb-activity__main">
        <p className="fb-activity__title">
          <strong>{group.title}</strong>
          {rest.length > 0 && (
            <span className="fb-activity__count">×{group.entries.length}</span>
          )}
        </p>
        <p className="fb-activity__meta">
          <span className="fb-activity__area">{group.area}</span>
          {group.actor && <span>by {group.actor}</span>}
          <time dateTime={first.at}>{when(first.at)}</time>
        </p>
        {first.detail && <p className="fb-activity__detail">{first.detail}</p>}
        <Reason text={first.reason} />
        {rest.length > 0 && (
          <details className="fb-activity__more">
            <summary>{rest.length} earlier</summary>
            <ul className="fb-admin-plain">
              {rest.map((entry) => (
                <li key={entry.key}>
                  <time dateTime={entry.at}>{when(entry.at)}</time>
                  {entry.detail ? ` · ${entry.detail}` : ""}
                  {entry.reason ? ` — “${entry.reason}”` : ""}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </li>
  );
}

/** Structured, grouped activity entries, with a View all toggle. */
export function ActivityFeed(props: {
  entries: readonly ActivityEntry[];
  /** Groups shown before "View all". */
  preview?: number;
  empty?: string;
}) {
  const [all, setAll] = useState(false);
  const groups = groupActivity(props.entries);
  const limit = props.preview ?? groups.length;
  const shown = all ? groups : groups.slice(0, limit);
  if (groups.length === 0)
    return <p>{props.empty ?? "No administrative actions recorded."}</p>;
  return (
    <>
      <ol className="fb-activity-list">
        {shown.map((group) => (
          <Item key={group.key} group={group} />
        ))}
      </ol>
      {groups.length > limit && (
        <button
          type="button"
          className="fb-admin-link"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? "Show fewer" : `View all (${groups.length})`}
        </button>
      )}
    </>
  );
}
