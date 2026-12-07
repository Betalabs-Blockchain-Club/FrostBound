import { useMemo } from "react";
import { createMockActivitiesApi } from "../features/activities/api.js";
import { ActivitiesScreen } from "../features/activities/ActivitiesScreen.js";
import "../components/ui/index.js";
import "./showcase.css";

/**
 * Dev preview of the activities screen (FB-19) against the mock API, at
 * /activities. The real screen is mounted by the app shell (FB-09) with
 * `createActivitiesApi`.
 */
export function ActivitiesPreview() {
  const api = useMemo(() => createMockActivitiesApi(), []);
  return (
    <div className="showcase">
      <header>
        <p className="showcase-eyebrow">Preview · mock API responses</p>
        <h1>Activities &amp; quests</h1>
      </header>
      <ActivitiesScreen api={api} />
    </div>
  );
}
