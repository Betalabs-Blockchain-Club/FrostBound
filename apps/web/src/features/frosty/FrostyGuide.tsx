import { useEffect, useState, type RefObject } from "react";
import { VILLAGE_LOCATIONS } from "../village3d/locations.js";
import ASK_FROSTY_GIF from "../../assets/frosty/ask-frosty.gif";
import { DialogueButton, FrostyDialogue } from "./FrostyDialogue.js";
import { Choice, FrostyStage } from "./FrostyStage.js";
import { TOPICS, TOUR_STEPS, contextTopics, type TopicId } from "./script.js";
import type { Frosty } from "./useFrosty.js";
import "./frosty.css";

/** Frosty's 2D side: launcher, story dialogue and the quest banner. */
export function FrostyGuide({
  frosty,
  playerName,
  featurePath,
  inVillage,
  surfaceOpen,
  compassRef,
  onBackToVillage,
  onFocusWorld,
}: {
  frosty: Frosty;
  playerName: string;
  featurePath: string;
  inVillage: boolean;
  surfaceOpen: boolean;
  compassRef: RefObject<HTMLDivElement | null>;
  onBackToVillage: () => void;
  onFocusWorld: () => void;
}) {
  const { step, chatOpen, setChatOpen, target, exploring } = frosty;
  const targetLabel = VILLAGE_LOCATIONS.find(({ id }) => id === target)?.label;
  // The tour belongs to the open village, never over a room's own controls.
  const touring = step && inVillage && !surfaceOpen && !chatOpen;
  const compass = target && inVillage && (
    <div ref={compassRef} className="fb-frosty-compass">
      <span className="fb-frosty-compass__arrow" aria-hidden="true">
        ➤
      </span>
      <span>
        {targetLabel} <span className="fb-frosty-compass__distance" />
      </span>
    </div>
  );
  const then = (action: () => void) => () => {
    action();
    onFocusWorld();
  };

  return (
    <>
      {touring && !exploring && <TourStage {...{ frosty, playerName, then }} />}

      {touring && exploring && (
        <FrostyDialogue
          label="Frosty's village tour"
          variant="compact"
          className="fb-fd--banner"
          mood="explaining"
          step={step.id}
          title="Frosty"
          actions={
            <>
              <DialogueButton onClick={then(frosty.skip)}>
                Skip tour
              </DialogueButton>
              <DialogueButton primary onClick={then(frosty.next)}>
                Next
              </DialogueButton>
            </>
          }
        >
          <p>{step.walk ? "Off you go, take a few steps!" : step.title}</p>
          {compass}
        </FrostyDialogue>
      )}

      {!step && compass && !chatOpen && !surfaceOpen && (
        <FrostyDialogue
          label="Frosty is guiding you"
          variant="compact"
          className="fb-fd--banner"
          mood="welcoming"
          title="Frosty"
          actions={
            <DialogueButton onClick={then(() => frosty.guideTo(null))}>
              Stop
            </DialogueButton>
          }
        >
          <p>This way!</p>
          {compass}
        </FrostyDialogue>
      )}

      {!touring && !chatOpen && (
        <button
          type="button"
          className="fb-frosty-launcher"
          aria-label="Ask Frosty"
          onClick={() => setChatOpen(true)}
        >
          <img
            className="fb-frosty-launcher__gif"
            src={ASK_FROSTY_GIF}
            alt=""
            draggable={false}
          />
          <span aria-hidden="true">Ask Frosty</span>
        </button>
      )}

      <FrostyChat
        frosty={frosty}
        playerName={playerName}
        featurePath={featurePath}
        inVillage={inVillage}
        onBackToVillage={onBackToVillage}
      />
    </>
  );
}

function TourStage({
  frosty,
  playerName,
  then,
}: {
  frosty: Frosty;
  playerName: string;
  then: (action: () => void) => () => void;
}) {
  const step = frosty.step!;
  const index = frosty.stepIndex!;
  const last = index === TOUR_STEPS.length - 1;
  const [asked, setAsked] = useState(false);
  useEffect(() => setAsked(false), [step.id]);
  const aside = asked ? step.aside : undefined;
  const reached = frosty.reached;
  const reaction = step.walk
    ? "Lovely walking! You've got your snow legs already."
    : "You found it! Take a peek whenever you like, then we'll carry on.";

  return (
    <FrostyStage
      key="tour"
      label="Frosty's village tour"
      step={step.id}
      mood={reached ? "celebrating" : (aside?.mood ?? step.mood)}
      eyebrow={
        index === 0
          ? "A winter welcome"
          : `Step ${index} of ${TOUR_STEPS.length - 1}`
      }
      title={reached ? "Wonderful!" : step.title}
      you={aside?.choice}
      text={
        reached
          ? reaction
          : (aside?.reply ??
            (index === 0 ? `Hello, ${playerName}! ${step.text}` : step.text))
      }
      progress={{ current: index, total: TOUR_STEPS.length }}
      corner={
        !last && (
          <button
            type="button"
            className="fb-frosty-corner"
            onClick={then(frosty.skip)}
          >
            Skip tour
          </button>
        )
      }
    >
      {!reached && (step.walk || step.target) && (
        <Choice primary onClick={then(frosty.explore)}>
          {step.walk ? "Let me try!" : "Show me the way"}
        </Choice>
      )}
      <Choice
        primary={reached || !(step.walk || step.target)}
        onClick={then(frosty.next)}
      >
        {index === 0 ? "Show me around" : last ? "Finish" : "Next"}
      </Choice>
      {!reached && !asked && step.aside && (
        <Choice onClick={() => setAsked(true)}>{step.aside.choice}</Choice>
      )}
      {last && (
        <Choice
          onClick={() => {
            frosty.next();
            frosty.setChatOpen(true);
          }}
        >
          I have a question
        </Choice>
      )}
    </FrostyStage>
  );
}

/** Stays mounted so the last answer survives closing the dialogue. */
function FrostyChat({
  frosty,
  playerName,
  featurePath,
  inVillage,
  onBackToVillage,
}: {
  frosty: Frosty;
  playerName: string;
  featurePath: string;
  inVillage: boolean;
  onBackToVillage: () => void;
}) {
  const { chatOpen, setChatOpen } = frosty;
  const [last, setLast] = useState<TopicId | null>(null);

  useEffect(() => setLast(null), [featurePath]);

  useEffect(() => {
    if (!chatOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // The chat is the top layer: leave any surface underneath open.
      event.preventDefault();
      event.stopPropagation();
      setChatOpen(false);
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [chatOpen, setChatOpen]);

  if (!chatOpen) return null;

  const answer = last ? TOPICS[last] : null;
  const suggestions = [
    ...new Set([...(answer?.followUps ?? []), ...contextTopics(featurePath)]),
  ]
    .filter((id) => id !== last)
    .slice(0, 4);

  return (
    <FrostyStage
      label="Chat with Frosty"
      mood={answer ? (answer.mood ?? "explaining") : "welcoming"}
      eyebrow="Your village guide"
      title={answer ? "Here's what I know" : `Hello again, ${playerName}!`}
      you={answer?.question}
      text={
        answer?.answer ??
        "What would you like to know? Pick a question and I'll do my best."
      }
      onBackdrop={() => setChatOpen(false)}
      corner={
        <button
          type="button"
          className="fb-frosty-corner"
          aria-label="Close Frosty"
          onClick={() => setChatOpen(false)}
        >
          ✕
        </button>
      }
    >
      {answer?.target && (
        <Choice
          primary
          onClick={() => {
            if (!inVillage) onBackToVillage();
            frosty.guideTo(answer.target!);
          }}
        >
          Show me the way
        </Choice>
      )}
      {suggestions.map((id) => (
        <Choice key={id} onClick={() => setLast(id)}>
          {TOPICS[id].question}
        </Choice>
      ))}
      <Choice
        onClick={() => {
          if (!inVillage) onBackToVillage();
          frosty.start(1);
        }}
      >
        Restart the tour
      </Choice>
    </FrostyStage>
  );
}
