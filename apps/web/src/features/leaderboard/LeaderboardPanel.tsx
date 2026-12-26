import { useState } from "react";
import { Snowflakes } from "../../components/ui/Snowflakes.js";
import { copyText } from "../village3d/PlayerIdRow.js";
import type {
  LeaderboardSnapshot,
  PlayerAchievement,
} from "@frostbound/contracts";

/** Copies one player's public Player ID, with a short confirmation. */
function CopyPlayerId({ id, name }: { id: string; name: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <button
      type="button"
      className="fb-copy-id"
      aria-label={`Copy Player ID of ${name}`}
      onClick={async () => {
        setState((await copyText(id)) ? "copied" : "failed");
        window.setTimeout(() => setState("idle"), 1800);
      }}
    >
      {state === "copied"
        ? "Copied!"
        : state === "failed"
          ? "Not copied"
          : "Copy ID"}
    </button>
  );
}

export interface LeaderboardPanelProps {
  snapshot: LeaderboardSnapshot | null;
  achievements: readonly PlayerAchievement[];
  loading?: boolean;
  error?: string | null;
  /** Player ID to email, sent by the server to staff only. */
  emails?: Readonly<Record<string, string>> | undefined;
  /** Loads the next page; the button shows only while players remain. */
  /** Staff only: why the emails are missing, when something went wrong. */
  emailNote?: string | null | undefined;
  onMore?: (() => void) | undefined;
  loadingMore?: boolean | undefined;
}

export function LeaderboardPanel({
  snapshot,
  achievements,
  loading = false,
  error = null,
  emails,
  emailNote,
  onMore,
  loadingMore = false,
}: LeaderboardPanelProps) {
  if (loading) {
    return (
      <section
        className="fb-card"
        aria-busy="true"
        aria-label="Hall of Fame and Achievements"
      >
        <h2>Hall of Fame &amp; Achievements</h2>
        <p className="note">Loading leaderboard and badges...</p>
      </section>
    );
  }

  if (error) {
    return (
      <section
        className="fb-card"
        role="alert"
        aria-label="Hall of Fame and Achievements"
      >
        <h2>Hall of Fame &amp; Achievements</h2>
        <p className="fb-error">{error}</p>
      </section>
    );
  }

  return (
    <section className="fb-card" aria-label="Hall of Fame and Achievements">
      <header className="fb-card-header">
        <div>
          <p className="eyebrow">Fair Play Standings</p>
          <h2>Hall of Fame</h2>
        </div>
        <span className="fb-badge">By Player Level</span>
      </header>

      {snapshot ? <p className="note">{snapshot.scoringRule}</p> : null}

      {!snapshot || snapshot.entries.length === 0 ? (
        <p className="note">
          No village contributions recorded yet. Complete a free activity to
          join the Hall of Fame.
        </p>
      ) : (
        <table className="fb-table">
          <thead>
            <tr>
              <th>Rank</th>
              <th>Villager</th>
              <th>Level</th>
              <th>Spent</th>
              <th>Badges</th>
              <th>Player ID</th>
            </tr>
          </thead>
          <tbody>
            {snapshot.entries.map((entry) => (
              <tr key={entry.playerId}>
                <td className="fb-tabular">#{entry.rank}</td>
                <td>
                  {entry.displayNameOrAlias}
                  {emails?.[entry.playerId] && (
                    <small className="fb-leaderboard__email">
                      {emails[entry.playerId]}
                    </small>
                  )}
                </td>
                <td className="fb-tabular">
                  {entry.level} · {entry.title}
                </td>
                <td className="fb-tabular">
                  <Snowflakes amount={entry.lifetimeSpent} />
                </td>
                <td className="fb-tabular">{entry.achievementCount}</td>
                <td>
                  <CopyPlayerId
                    id={entry.playerId}
                    name={entry.displayNameOrAlias}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {emailNote && <p className="note">{emailNote}</p>}
      {snapshot && snapshot.total !== undefined && (
        <p className="note fb-leaderboard__count">
          Showing {snapshot.entries.length} of {snapshot.total} players
          {onMore && snapshot.entries.length < snapshot.total && (
            <>
              {" "}
              <button
                type="button"
                className="fb-copy-id"
                disabled={loadingMore}
                onClick={onMore}
              >
                {loadingMore ? "Loading…" : "Show more"}
              </button>
            </>
          )}
        </p>
      )}

      <h3>Achievements</h3>
      {achievements.length === 0 ? (
        <p className="note">Sign in to track your personal winter badges.</p>
      ) : (
        <ul className="fb-achievement-grid">
          {achievements.map((item) => (
            <li
              key={item.achievement.id}
              className={
                item.unlocked
                  ? "fb-achievement fb-achievement-unlocked"
                  : "fb-achievement"
              }
            >
              <div>
                <strong>{item.achievement.title}</strong>
                <p className="note">{item.achievement.description}</p>
              </div>
              <span className="fb-tabular">
                {item.unlocked ? "Unlocked" : `${item.progress}/${item.target}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
