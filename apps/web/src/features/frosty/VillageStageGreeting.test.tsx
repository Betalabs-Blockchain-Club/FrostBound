import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StageUnlockedDialogue } from "./VillageStageGreeting.js";
import { STAGE_NEWS, unlocksBetween } from "./stageUnlocks.js";

describe("StageUnlockedDialogue", () => {
  it("shows the stage, one line and a picture for each new thing", () => {
    const html = renderToStaticMarkup(
      <StageUnlockedDialogue
        stage={2}
        unlocks={unlocksBetween(1, 2)}
        onClose={() => undefined}
      />,
    );
    expect(html).toContain("Awakening!");
    expect(html).toContain(STAGE_NEWS[2].line);
    for (const unlock of STAGE_NEWS[2].unlocks)
      expect(html).toContain(unlock.label.replace("'", "&#x27;"));
    expect(html.match(/viewBox="0 0 48 48"/g)).toHaveLength(
      STAGE_NEWS[2].unlocks.length,
    );
    expect(html).toContain("Let&#x27;s explore!");
  });
});
