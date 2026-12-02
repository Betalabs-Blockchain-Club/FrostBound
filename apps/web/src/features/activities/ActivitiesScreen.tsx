import { useEffect, useMemo, useSyncExternalStore } from "react";
import { ErrorState, LoadingState } from "../../components/ui/index.js";
import { ActivitiesPanel } from "./ActivitiesPanel.js";
import type { ActivitiesApi } from "./api.js";
import { createActivitiesStore } from "./activitiesStore.js";

/** Loads activities and quests from `api` and renders the panel. */
export function ActivitiesScreen({ api }: { api: ActivitiesApi }) {
  const store = useMemo(() => createActivitiesStore(api), [api]);
  const state = useSyncExternalStore(store.subscribe, store.getState);

  useEffect(() => {
    void store.load();
  }, [store]);

  if (state.status === "loading")
    return <LoadingState label="Gathering today's activities…" />;
  if (state.status === "error")
    return (
      <ErrorState message={state.message} onRetry={() => void store.load()} />
    );

  return (
    <ActivitiesPanel
      list={state.list}
      quests={state.quests}
      completingId={state.completingId}
      notice={state.notice}
      actionError={state.actionError}
      onComplete={(id) => void store.complete(id)}
      onDismissNotice={store.dismissNotice}
    />
  );
}
