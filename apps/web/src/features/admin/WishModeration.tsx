import { useCallback, useEffect, useState } from "react";
import type { CommunityApi, ModerationWish } from "../community/api.js";

/** Every public wish, with Hide/Show, Warn and Lock/Unlock messaging. */
export function WishModeration({ api }: { api: CommunityApi }) {
  const [wishes, setWishes] = useState<ModerationWish[] | null>(null);
  const [locked, setLocked] = useState<Set<string>>(new Set());
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await api.listWishesForModeration?.();
      if (!result) return;
      setWishes(result.items);
      const authors = [...new Set(result.items.map((wish) => wish.playerId))];
      void api
        .playerEmails?.(authors.slice(0, 100))
        .then((known) => setEmails((before) => ({ ...before, ...known })))
        .catch(() => undefined);
      setLocked(new Set(result.locked.map((entry) => entry.playerId)));
      setError(null);
    } catch {
      setError("The wishes could not be loaded.");
    }
  }, [api]);
  useEffect(() => void load(), [load]);

  const run = async (done: string, action: () => Promise<void> | undefined) => {
    try {
      await action();
      setNote(done);
      await load();
    } catch {
      setError("That action failed.");
    }
  };

  if (!api.listWishesForModeration) return null;
  return (
    <section aria-label="All community wishes" className="fb-card">
      <h3>All community wishes</h3>
      {error && (
        <p className="fb-inline-error" role="alert">
          {error}
        </p>
      )}
      {note && <p role="status">{note}</p>}
      {wishes?.length === 0 && <p>No public wishes yet.</p>}
      <ul className="fb-admin-wishes">
        {wishes?.map((wish) => (
          <li key={wish.id} data-hidden={wish.hidden || undefined}>
            <p>{wish.content}</p>
            <small>
              {wish.playerId}
              {emails[wish.playerId]
                ? ` · ${emails[wish.playerId]}`
                : ""} · {new Date(wish.createdAt).toLocaleString()}
              {wish.hidden ? " · hidden" : ""}
              {locked.has(wish.playerId) ? " · messaging locked" : ""}
            </small>
            <div className="fb-admin-wishes__actions">
              <button
                type="button"
                onClick={() =>
                  void run(wish.hidden ? "Wish shown." : "Wish hidden.", () =>
                    api.setWishHidden?.(wish.id, !wish.hidden),
                  )
                }
              >
                {wish.hidden ? "Show" : "Hide"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const message = window.prompt(
                    "Warning to send to this player (they get a letter and a pop-up):",
                  );
                  if (message?.trim())
                    void run("Warning sent.", () =>
                      api.warnPlayer?.(wish.playerId, message.trim()),
                    );
                }}
              >
                Warn
              </button>
              <button
                type="button"
                onClick={() => {
                  const lock = !locked.has(wish.playerId);
                  const reason = window.prompt(
                    lock
                      ? "Why is messaging being locked?"
                      : "Why is the lock being lifted?",
                  );
                  if (reason?.trim())
                    void run(lock ? "Messaging locked." : "Lock lifted.", () =>
                      api.setMessagingLocked?.(
                        wish.playerId,
                        lock,
                        reason.trim(),
                      ),
                    );
                }}
              >
                {locked.has(wish.playerId) ? "Lift lock" : "Lock messaging"}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
