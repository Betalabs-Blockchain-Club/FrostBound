/**
 * Frosty's short introduction to the Reindeer Stable. It is written from the
 * stable's own job list, so it cannot drift from what the stable offers, and
 * it says plainly that nothing here earns a reward.
 */
import { useState } from "react";
import { DialogueButton, FrostyDialogue } from "../frosty/FrostyDialogue.js";
import { JOBS, type Job } from "./stable.js";
import { loadPreference, savePreference } from "./store.js";

const SEEN = "stable.intro";

/** What the stable offers, in the order the care buttons show it. */
export const STABLE_JOB_LINES: readonly string[] = (
  Object.keys(JOBS) as Job[]
).map((job) => `${JOBS[job].name}: ${JOBS[job].hint}`);

export function StableIntro() {
  const [open, setOpen] = useState(() => !loadPreference(SEEN, false));
  const close = () => {
    savePreference(SEEN, true);
    setOpen(false);
  };
  if (!open)
    return (
      <button
        type="button"
        className="fb-stable-intro__again"
        onClick={() => setOpen(true)}
      >
        How it works
      </button>
    );
  return (
    <FrostyDialogue
      label="Frosty explains the Reindeer Stable"
      className="fb-stable-intro fb-fd--below-bar"
      variant="instructional"
      mood="explaining"
      eyebrow="The Book of Winter Traditions"
      title="Frosty says: welcome to the stable!"
      lead="Look after Comet, Dancer and Vixen. Pick a reindeer, then pick a kind of care:"
      items={STABLE_JOB_LINES}
      notes={[
        {
          label: "Controls:",
          text: "use the buttons in the care panel, or tap the reindeer, the mess or the glowing markers in the scene. Pause or exit any time from the top of the activity.",
        },
        {
          label: "No rewards.",
          tone: "rubric",
          text: "Every job here is just for fun: nothing earns Snowflakes, items or levels. Rewards come from the quests. What your reindeer wear is remembered on this device.",
        },
      ]}
      onEscape={close}
      actions={
        <DialogueButton seal autoFocus onClick={close}>
          Got it
        </DialogueButton>
      }
    />
  );
}
