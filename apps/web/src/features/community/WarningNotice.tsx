import { useEffect, useState } from "react";
import type { CommunityApi, PlayerWarningNotice } from "./api.js";

/** Shows a moderator's warning once; the player must dismiss it. */
export function WarningNotice({
  api,
}: {
  api: CommunityApi | null | undefined;
}) {
  const [warnings, setWarnings] = useState<PlayerWarningNotice[]>([]);
  useEffect(() => {
    let live = true;
    void api
      ?.getMyWarnings?.()
      .then((items) => live && setWarnings(items))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api]);
  const warning = warnings[0];
  if (!warning) return null;
  return (
    <div
      className="fb-warning-notice"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="fb-warning-title"
    >
      <div className="fb-warning-notice__card">
        <h2 id="fb-warning-title">A note from the village moderators</h2>
        <p>{warning.message}</p>
        <button
          type="button"
          autoFocus
          onClick={() => {
            void api?.acknowledgeWarning?.(warning.id).catch(() => undefined);
            setWarnings((items) => items.slice(1));
          }}
        >
          I understand
        </button>
      </div>
    </div>
  );
}
