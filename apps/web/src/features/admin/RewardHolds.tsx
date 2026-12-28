import { useCallback, useEffect, useState } from "react";
import type { CommunityApi, RewardHoldItem } from "../community/api.js";

/** Accounts whose rewards were paused after repeated scripted-looking claims. */
export function RewardHolds({ api }: { api: CommunityApi }) {
  const [holds, setHolds] = useState<RewardHoldItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const items = await api.listRewardHolds?.();
      if (items) setHolds(items);
      setError(null);
    } catch {
      setError("The paused accounts could not be loaded.");
    }
  }, [api]);
  useEffect(() => void load(), [load]);
  if (!api.listRewardHolds) return null;
  return (
    <section aria-label="Accounts with paused rewards">
      <h3>Paused rewards</h3>
      <p className="fb-note">
        Accounts that kept claiming rewards without playing the card first.
        Nothing is deleted; release an account once you have looked.
      </p>
      {error && <p role="alert">{error}</p>}
      {holds?.length === 0 && <p>No account is paused.</p>}
      <ul className="fb-admin-wishes">
        {holds?.map((hold) => (
          <li key={hold.playerId}>
            <p>{hold.reason}</p>
            <small>
              {hold.playerId} · {new Date(hold.flaggedAt).toLocaleString()}
            </small>
            <div className="fb-admin-wishes__actions">
              <button
                type="button"
                onClick={() =>
                  void api
                    .releaseRewardHold?.(hold.playerId)
                    .then(load)
                    .catch(() =>
                      setError("That account could not be released."),
                    )
                }
              >
                Release rewards
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
