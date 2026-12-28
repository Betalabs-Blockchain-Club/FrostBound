import { ActivityFeed } from "./ActivityFeed.js";
import { activityFrom } from "./activity.js";
import { useEffect, useState } from "react";
import {
  QUEST_LOCALITIES,
  STAGE_NAMES,
  type GameAuditRecord,
  type GameSection,
  type GameSettings,
} from "@frostbound/contracts";

export interface GameOverview {
  settings: GameSettings;
  village: {
    stage: number;
    mode: "manual" | "automatic";
    automaticStage: number;
    communityLevel?: number;
    nextStageAt?: number | null;
    thresholds?: number[];
  };
  quests: Array<{
    locality: string;
    quests: Array<{
      id: string;
      title: string;
      objective: string;
      difficulty: string;
      reward: number;
      enabled: boolean;
    }>;
  }>;
  story: Array<{
    id: string;
    title: string;
    description: string;
    enabled: boolean;
    requiredActivityIds: string[];
  }>;
  activities: Array<{ id: string; name: string; enabled: boolean }>;
  items: Array<{
    id: string;
    name: string;
    category: string;
    price: number;
    enabled: boolean;
  }>;
  history: GameAuditRecord[];
}

export interface GameApi {
  getGame(): Promise<GameOverview>;
  changeGame(
    section: GameSection,
    target: string,
    value: unknown,
    reason: string,
  ): Promise<unknown>;
}

/** Saves one change; resolves true when the server accepted it. */
export type Save = (
  section: GameSection,
  target: string,
  value: unknown,
) => Promise<boolean> | void;

export type Notice = { kind: "ok" | "error"; text: string } | null;

const words = (id: string) => id.replace(/[_-]+/g, " ");
/** A datetime-local value as the moment it names, or null when left empty. */
const moment = (v: FormDataEntryValue | null) =>
  v ? new Date(String(v)).toISOString() : null;

/** On/Off as text and colour, never colour alone. */
export function StatusBadge({ on, label }: { on: boolean; label?: string }) {
  return (
    <span className="fb-admin-badge" data-on={on}>
      {label ?? (on ? "On" : "Off")}
    </span>
  );
}

/**
 * A settings form. It says when it has unsaved changes and lets the admin
 * cancel them; it clears once the change is saved.
 */
function Fields(props: {
  onSubmit: (data: FormData) => Promise<boolean> | void;
  label: string;
  children: React.ReactNode;
}) {
  const [dirty, setDirty] = useState(false);
  return (
    <form
      className="fb-admin-row fb-admin-form"
      data-dirty={dirty}
      onChange={() => setDirty(true)}
      onReset={() => setDirty(false)}
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        void Promise.resolve(props.onSubmit(new FormData(form))).then((ok) => {
          if (ok !== false) setDirty(false);
        });
      }}
    >
      {props.children}
      <button type="submit" className="fb-admin-primary">
        {props.label}
      </button>
      {dirty && (
        <>
          <button type="reset">Cancel</button>
          <span className="fb-admin-dirty" role="status">
            Unsaved changes
          </span>
        </>
      )}
    </form>
  );
}

function Toggle(props: {
  on: boolean;
  name: string;
  set: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      aria-label={`${props.on ? "Disable" : "Enable"} ${props.name}`}
      onClick={() => props.set(!props.on)}
    >
      {props.on ? "Disable" : "Enable"}
    </button>
  );
}

/** A button that asks "are you sure?" before doing something that cannot be quietly undone. */
export function Confirm(props: {
  label: string;
  question: string;
  confirmLabel: string;
  onConfirm: () => void;
  /** Return false to stop before asking (for example, no reason yet). */
  check?: () => boolean;
  disabled?: boolean;
  danger?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  if (asking)
    return (
      <div
        className="fb-admin-confirm"
        role="alertdialog"
        aria-label={`Confirm: ${props.label}`}
      >
        <p>{props.question}</p>
        <button
          type="button"
          className={props.danger ? "fb-admin-danger" : "fb-admin-primary"}
          onClick={() => {
            setAsking(false);
            props.onConfirm();
          }}
        >
          {props.confirmLabel}
        </button>
        <button type="button" onClick={() => setAsking(false)}>
          Cancel
        </button>
      </div>
    );
  return (
    <button
      type="button"
      disabled={props.disabled}
      className={props.danger ? "fb-admin-danger" : undefined}
      onClick={() => {
        if (!props.check || props.check()) setAsking(true);
      }}
    >
      {props.label}
    </button>
  );
}

export function SectionCard(props: {
  id: string;
  title: string;
  hint?: string;
  tone?: "global";
  children: React.ReactNode;
}) {
  return (
    <section
      className="fb-admin-card"
      data-tone={props.tone}
      aria-labelledby={props.id}
    >
      <h2 id={props.id}>{props.title}</h2>
      {props.hint && <p className="fb-admin-hint">{props.hint}</p>}
      {props.children}
    </section>
  );
}

export function VillageSection(props: {
  game: GameOverview;
  save: Save;
  needReason: () => boolean;
  onPreview: (stage: number) => void;
}) {
  const { game, save } = props;
  const [stage, setStage] = useState(game.village.stage);
  const manual = game.village.mode === "manual";
  return (
    <>
      <SectionCard
        id="fb-ops-stage"
        title="Village progression"
        hint="Which stage of the village every player sees."
      >
        <p role="status">
          Showing stage {game.village.stage} (
          {STAGE_NAMES[game.village.stage - 1]}) —{" "}
          <StatusBadge
            on={!manual}
            label={manual ? "Manual override" : "Automatic progression"}
          />
          . The village's pooled spending has earned stage{" "}
          {game.village.automaticStage} (
          {STAGE_NAMES[game.village.automaticStage - 1]}).
        </p>
        <p>
          Village Snowflakes spent {game.village.communityLevel ?? "—"}
          {game.village.nextStageAt
            ? ` · next stage at ${game.village.nextStageAt}`
            : " · highest stage earned"}
        </p>
      </SectionCard>
      <SectionCard
        id="fb-ops-previews"
        title="Stage previews"
        hint="Look at a stage yourself. Nothing changes for players."
      >
        <ul className="fb-admin-plain">
          {STAGE_NAMES.map((name, i) => (
            <li key={name} className="fb-admin-row">
              <span>
                {i + 1}. {name} · from level{" "}
                {game.village.thresholds?.[i] ?? "—"}
                {game.village.stage === i + 1 && (
                  <StatusBadge on label="Showing now" />
                )}
              </span>
              <button type="button" onClick={() => props.onPreview(i + 1)}>
                Preview {i + 1}
              </button>
            </li>
          ))}
        </ul>
      </SectionCard>
      <SectionCard
        id="fb-ops-global"
        tone="global"
        title="Change the stage for all players"
        hint="These affect every player at once and are recorded with your reason."
      >
        <label>
          Stage{" "}
          <select value={stage} onChange={(e) => setStage(+e.target.value)}>
            {STAGE_NAMES.map((name, i) => (
              <option key={name} value={i + 1}>
                {i + 1}. {name}
              </option>
            ))}
          </select>
        </label>
        <div className="fb-admin-row">
          <Confirm
            label="Apply to all players"
            question={`Show stage ${stage} (${STAGE_NAMES[stage - 1]}) to every player now?`}
            confirmLabel={`Yes, apply stage ${stage}`}
            check={props.needReason}
            danger
            onConfirm={() => void save("stage", "village", { stage })}
          />
          <Confirm
            label="Return to automatic"
            question="Go back to the stage the community levels have earned?"
            confirmLabel="Yes, return to automatic"
            check={props.needReason}
            disabled={!manual}
            onConfirm={() => void save("stage", "village", null)}
          />
        </div>
      </SectionCard>
    </>
  );
}

export function GameplaySection(props: { game: GameOverview; save: Save }) {
  const { game, save } = props;
  const [place, setPlace] = useState<string>(QUEST_LOCALITIES[0]);
  const [find, setFind] = useState("");
  const rotation = game.settings.rotation[place] ?? { enabled: true, count: 6 };
  const allQuests = game.quests.find((q) => q.locality === place)?.quests ?? [];
  const needle = find.trim().toLowerCase();
  const quests = needle
    ? allQuests.filter((q) =>
        `${q.title} ${q.objective}`.toLowerCase().includes(needle),
      )
    : allQuests;
  const missions = [
    ...game.story,
    ...Object.entries(game.settings.story)
      .filter(([id]) => !game.story.some((s) => s.id === id))
      .map(([id, s]) => ({
        id,
        title: s.title ?? id,
        description: s.description ?? "",
        enabled: s.enabled ?? true,
        requiredActivityIds: s.requiredActivityIds ?? [],
      })),
  ];
  return (
    <>
      <SectionCard
        id="fb-ops-quests"
        title="Quests"
        hint="Daily quests for each place: how many rotate in, and each quest's wording and reward."
      >
        <div className="fb-admin-row">
          <label>
            Place{" "}
            <select value={place} onChange={(e) => setPlace(e.target.value)}>
              {QUEST_LOCALITIES.map((id) => (
                <option key={id} value={id}>
                  {words(id)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Find a quest{" "}
            <input
              type="search"
              value={find}
              placeholder="Title or objective"
              onChange={(e) => setFind(e.target.value)}
            />
          </label>
        </div>
        <h3>Daily rotation</h3>
        <Fields
          key={`rotation-${place}-${rotation.count}-${rotation.enabled}`}
          label="Save rotation"
          onSubmit={(data) =>
            save("rotation", place, {
              enabled: data.get("enabled") === "on",
              count: Number(data.get("count")),
            })
          }
        >
          <label>
            <input
              type="checkbox"
              name="enabled"
              defaultChecked={rotation.enabled}
            />{" "}
            Daily quests on
          </label>
          <label>
            Per day{" "}
            <input
              type="number"
              name="count"
              min={0}
              max={6}
              defaultValue={rotation.count}
            />
          </label>
        </Fields>
        <h3>
          Quests here ({quests.length}
          {needle ? ` of ${allQuests.length}` : ""})
        </h3>
        {quests.length === 0 && <p>No quests match.</p>}
        {quests.map((quest) => (
          <details key={quest.id}>
            <summary>
              {quest.title} · {quest.difficulty} · {quest.reward} ❄
              {quest.enabled ? "" : " · disabled"}
            </summary>
            <Fields
              label="Save quest"
              onSubmit={(data) =>
                save("quests", quest.id, {
                  title: data.get("title"),
                  objective: data.get("objective"),
                  difficulty: data.get("difficulty"),
                  reward: Number(data.get("reward")),
                })
              }
            >
              <label>
                Title <input name="title" defaultValue={quest.title} />
              </label>
              <label>
                Objective{" "}
                <input name="objective" defaultValue={quest.objective} />
              </label>
              <label>
                Difficulty{" "}
                <select name="difficulty" defaultValue={quest.difficulty}>
                  <option>easy</option>
                  <option>medium</option>
                  <option>hard</option>
                </select>
              </label>
              <label>
                Reward{" "}
                <input
                  type="number"
                  name="reward"
                  min={1}
                  max={100}
                  defaultValue={quest.reward}
                />
              </label>
            </Fields>
            <Toggle
              on={quest.enabled}
              name={quest.title}
              set={(enabled) => void save("quests", quest.id, { enabled })}
            />
          </details>
        ))}
        <details>
          <summary>Add a quest here</summary>
          <Fields
            label="Add quest"
            onSubmit={(data) =>
              save("quests", `custom_${Date.now().toString(36)}`, {
                locality: place,
                templateId: data.get("templateId"),
                title: data.get("title"),
                objective: data.get("objective"),
              })
            }
          >
            <label>
              Puzzle like{" "}
              <select name="templateId">
                {allQuests
                  .filter((q) => !q.id.startsWith("custom_"))
                  .map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.title}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Title <input name="title" required />
            </label>
            <label>
              Objective <input name="objective" required />
            </label>
          </Fields>
        </details>
      </SectionCard>

      <SectionCard
        id="fb-ops-story"
        title="Storyline"
        hint="The village missions, in order. Each is finished by completing its activities."
      >
        {missions.map((mission) => {
          const edit = game.settings.story[mission.id] ?? {};
          return (
            <StoryForm
              key={mission.id}
              id={mission.id}
              label={edit.title ?? mission.title}
              values={{ ...mission, ...edit }}
              activities={game.activities}
              save={save}
            />
          );
        })}
        <StoryForm
          label="Add a mission"
          values={{}}
          activities={game.activities}
          save={save}
        />
      </SectionCard>
    </>
  );
}

export function EventsSection(props: { game: GameOverview; save: Save }) {
  const { game, save } = props;
  return (
    <>
      <SectionCard
        id="fb-ops-news"
        title="Announcements"
        hint="Messages players see in the village."
      >
        {Object.entries(game.settings.announcements).map(([id, note]) => (
          <p key={id} className="fb-admin-row">
            <span>
              <strong>{note.title}</strong> — {note.body}
              {note.enabled ? "" : " (hidden)"}
            </span>
            <Confirm
              label="Remove"
              question={`Remove “${note.title}” for everyone?`}
              confirmLabel="Yes, remove it"
              danger
              onConfirm={() => void save("announcements", id, null)}
            />
          </p>
        ))}
        <h3>New announcement</h3>
        <Fields
          label="Publish announcement"
          onSubmit={(data) =>
            save("announcements", `note_${Date.now().toString(36)}`, {
              enabled: true,
              title: data.get("title"),
              body: data.get("body"),
              from: moment(data.get("from")),
              until: moment(data.get("until")),
            })
          }
        >
          <label>
            Title <input name="title" required maxLength={80} />
          </label>
          <label>
            Message <input name="body" required maxLength={500} />
          </label>
          <label>
            From <input type="datetime-local" name="from" />
          </label>
          <label>
            Until <input type="datetime-local" name="until" />
          </label>
        </Fields>
      </SectionCard>
    </>
  );
}

export function ShopsSection(props: { game: GameOverview; save: Save }) {
  const { game, save } = props;
  const [find, setFind] = useState("");
  const needle = find.trim().toLowerCase();
  const items = needle
    ? game.items.filter((i) => i.name.toLowerCase().includes(needle))
    : game.items;
  const categories = [...new Set(items.map((i) => i.category))];
  return (
    <SectionCard
      id="fb-ops-shop"
      title="Shop catalogue"
      hint="Prices and availability, by shop category."
    >
      <label>
        Find an item{" "}
        <input
          type="search"
          value={find}
          placeholder="Item name"
          onChange={(e) => setFind(e.target.value)}
        />
      </label>
      {categories.length === 0 && <p>No items match.</p>}
      {categories.map((category) => {
        const inCategory = items.filter((i) => i.category === category);
        return (
          <details key={category} open={needle ? true : undefined}>
            <summary>
              {words(category)} ({inCategory.length})
            </summary>
            {inCategory.map((item) => (
              <div key={item.id} className="fb-admin-row">
                <Fields
                  key={item.price}
                  label="Save price"
                  onSubmit={(data) =>
                    save("items", item.id, {
                      price: Number(data.get("price")),
                    })
                  }
                >
                  <label>
                    {item.name}
                    {item.enabled ? "" : " (unavailable)"}{" "}
                    <input
                      type="number"
                      name="price"
                      min={1}
                      max={1000}
                      defaultValue={item.price}
                    />{" "}
                    ❄
                  </label>
                </Fields>
                <StatusBadge
                  on={item.enabled}
                  label={item.enabled ? "On sale" : "Unavailable"}
                />
                <Toggle
                  on={item.enabled}
                  name={item.name}
                  set={(enabled) => void save("items", item.id, { enabled })}
                />
              </div>
            ))}
          </details>
        );
      })}
    </SectionCard>
  );
}

/** Every recorded change to the game's settings, newest first. */
export function GameHistory({ game }: { game: GameOverview }) {
  const [find, setFind] = useState("");
  const needle = find.trim().toLowerCase();
  const entries = activityFrom(game.history, [], (section, id) => {
    if (section === "items") return game.items.find((i) => i.id === id)?.name;
    if (section === "story") return game.story.find((m) => m.id === id)?.title;
    if (section === "quests")
      return game.quests
        .flatMap((place) => place.quests)
        .find((q) => q.id === id)?.title;
    return undefined;
  }).filter(
    (e) =>
      !needle ||
      `${e.title} ${e.area} ${e.actor ?? ""} ${e.reason}`
        .toLowerCase()
        .includes(needle),
  );
  return (
    <>
      <label>
        Find a change{" "}
        <input
          type="search"
          value={find}
          placeholder="Section, person or reason"
          onChange={(e) => setFind(e.target.value)}
        />
      </label>
      <ActivityFeed
        entries={entries}
        preview={10}
        empty={
          game.history.length === 0 ? "No changes yet." : "No changes match."
        }
      />
    </>
  );
}

function StoryForm(props: {
  id?: string;
  label: string;
  values: {
    chapter?: string;
    title?: string;
    description?: string;
    enabled?: boolean;
    requiredActivityIds?: string[];
    availableFrom?: string | null;
    availableUntil?: string | null;
  };
  activities: Array<{ id: string }>;
  save: Save;
}) {
  const v = props.values;
  return (
    <details>
      <summary>
        {v.chapter ? `${v.chapter}: ` : ""}
        {props.label}
      </summary>
      <Fields
        label="Save mission"
        onSubmit={(data) =>
          props.save("story", props.id ?? `custom_${Date.now().toString(36)}`, {
            enabled: data.get("enabled") === "on",
            ...(data.get("chapter") ? { chapter: data.get("chapter") } : {}),
            title: data.get("title"),
            description: data.get("description"),
            requiredActivityIds: data.getAll("objective"),
            availableFrom: moment(data.get("from")),
            availableUntil: moment(data.get("until")),
          })
        }
      >
        <label>
          Chapter <input name="chapter" defaultValue={v.chapter} />
        </label>
        <label>
          Mission <input name="title" required defaultValue={v.title} />
        </label>
        <label>
          Description{" "}
          <input name="description" required defaultValue={v.description} />
        </label>
        <fieldset>
          <legend>Objectives</legend>
          {props.activities.map((a) => (
            <label key={a.id}>
              <input
                type="checkbox"
                name="objective"
                value={a.id}
                defaultChecked={v.requiredActivityIds?.includes(a.id)}
              />{" "}
              {words(a.id)}
            </label>
          ))}
        </fieldset>
        <label>
          <input
            type="checkbox"
            name="enabled"
            defaultChecked={v.enabled ?? true}
          />{" "}
          Enabled
        </label>
        <label>
          Available from <input type="datetime-local" name="from" />
        </label>
        <label>
          Until <input type="datetime-local" name="until" />
        </label>
      </Fields>
    </details>
  );
}

/**
 * Loads the game's settings and saves changes to them, each with the reason
 * the admin wrote. Every page of game controls uses one of these.
 */
export function useGameOps(api: GameApi) {
  const [game, setGame] = useState<GameOverview | null>(null);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const load = async () => {
    try {
      setGame(await api.getGame());
    } catch (cause) {
      setNotice({
        kind: "error",
        text: cause instanceof Error ? cause.message : "Could not load.",
      });
    }
  };
  useEffect(() => {
    void load();
  }, [api]);

  const needReason = () => {
    if (reason.trim().length >= 3) return true;
    setNotice({ kind: "error", text: "Write a reason for the change first." });
    return false;
  };

  const save: Save = async (section, target, value) => {
    if (!needReason()) return false;
    try {
      await api.changeGame(section, target, value, reason.trim());
      setNotice({ kind: "ok", text: "Saved." });
      await load();
      return true;
    } catch (cause) {
      setNotice({
        kind: "error",
        text: cause instanceof Error ? cause.message : "Change failed.",
      });
      return false;
    }
  };
  return { game, reason, setReason, notice, save, needReason };
}

/** The reason every change is recorded with, and the result of the last one. */
export function ReasonBar(props: {
  reason: string;
  setReason: (reason: string) => void;
  notice: Notice;
}) {
  return (
    <div className="fb-admin-reason">
      <label>
        Reason for change (recorded){" "}
        <input
          value={props.reason}
          onChange={(e) => props.setReason(e.target.value)}
        />
      </label>
      {props.notice && (
        <p
          className="fb-admin-notice"
          data-kind={props.notice.kind}
          role={props.notice.kind === "error" ? "alert" : "status"}
        >
          {props.notice.text}
        </p>
      )}
    </div>
  );
}

export function previewStage(stage: number) {
  history.pushState({}, "", `/?previewStage=${stage}`);
  dispatchEvent(new PopStateEvent("popstate"));
}
