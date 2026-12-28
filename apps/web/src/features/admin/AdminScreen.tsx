import { RewardHolds } from "./RewardHolds.js";
import { WishModeration } from "./WishModeration.js";
import { useEffect, useState, type ReactNode } from "react";
import type {
  AdminAuditEvent,
  ModerationAction,
  ModerationQueueItem,
  OptionalFeatureFlags,
  PostOfficeMessageReport,
} from "@frostbound/contracts";
import { STAGE_NAMES } from "@frostbound/contracts";
import { ApiRequestError } from "../../lib/api.js";
import { AccessDeniedScreen } from "../app/AppShell.js";
import { ErrorState, LoadingState } from "../../components/ui/States.js";
import type { CommunityApi } from "../community/api.js";
import type { OptionalFeatureApi } from "../optional/api.js";
import {
  EventsSection,
  GameHistory,
  GameplaySection,
  ReasonBar,
  SectionCard,
  ShopsSection,
  StatusBadge,
  VillageSection,
  previewStage,
  useGameOps,
  type GameApi,
  type GameOverview,
} from "./GameOps.js";
import { ActivityFeed } from "./ActivityFeed.js";
import { SecretSantaControls, SecretSantaReports } from "./SecretSantaAdmin.js";
import { activityFrom } from "./activity.js";
import { AdminNav, select } from "./AdminNav.js";
import {
  sectionForPath,
  type AdminSection,
  type AdminSectionId,
} from "./sections.js";

export function AdminShell(props: {
  path: string;
  roles: readonly string[];
  badges?: Partial<Record<AdminSectionId, number>>;
  onSelect?: ((path: string) => void) | undefined;
  children: ReactNode;
}) {
  const section = sectionForPath(props.path);
  return (
    <section className="fb-page fb-admin">
      <header className="fb-admin-header">
        <h1 className="fb-page-title">FROSTBOUND Admin</h1>
      </header>
      <div className="fb-admin-layout">
        <AdminNav
          path={props.path}
          roles={props.roles}
          onSelect={props.onSelect}
          {...(props.badges ? { badges: props.badges } : {})}
        />
        <div className="fb-admin-body">
          <header className="fb-admin-section-head">
            <h2 className="fb-admin-section-title">{section.label}</h2>
            <p>{section.description}</p>
            <p className="fb-admin-who">
              Signed in with: {props.roles.join(", ")}
            </p>
          </header>
          {props.children}
        </div>
      </div>
    </section>
  );
}

function Searchable(props: {
  label: string;
  value: string;
  set: (v: string) => void;
}) {
  return (
    <label className="fb-admin-search">
      {props.label}{" "}
      <input
        type="search"
        value={props.value}
        onChange={(e) => props.set(e.target.value)}
      />
    </label>
  );
}

export function ModerationSection(props: {
  reports: readonly ModerationQueueItem[];
  messageReports: readonly PostOfficeMessageReport[];
  audit: readonly AdminAuditEvent[];
  actionError: string | null;
  onModerate: (
    reportId: string,
    action: ModerationAction,
    reason: string,
  ) => void;
  onModerateMessage: (
    reportId: string,
    action: "remove" | "dismiss",
    reason: string,
  ) => void;
  /** Where the game-settings change history goes, for administrators. */
  gameHistory?: ReactNode;
  /** The Secret Santa reports queue, when that feature is on. */
  santaReports?: ReactNode;
  /** Every public wish, with hide, warn and lock. */
  wishTools?: ReactNode;
}) {
  const [findReport, setFindReport] = useState("");
  const [findAudit, setFindAudit] = useState("");
  const rq = findReport.trim().toLowerCase();
  const aq = findAudit.trim().toLowerCase();
  const reports = rq
    ? props.reports.filter(({ report, content }) =>
        `${report.reason} ${report.details} ${content.content}`
          .toLowerCase()
          .includes(rq),
      )
    : props.reports;
  const audit = aq
    ? props.audit.filter((e) =>
        `${e.action} ${e.target} ${e.reason}`.toLowerCase().includes(aq),
      )
    : props.audit;
  return (
    <>
      {props.actionError && (
        <p className="fb-inline-error" role="alert">
          {props.actionError}
        </p>
      )}
      <SectionCard
        id="fb-admin-moderation"
        title="Public content reports"
        hint="Reports from players about public wishes and notes."
      >
        {props.reports.length > 0 && (
          <Searchable
            label="Find a report"
            value={findReport}
            set={setFindReport}
          />
        )}
        {props.reports.length === 0 ? (
          <p>No reports are awaiting review.</p>
        ) : reports.length === 0 ? (
          <p>No reports match.</p>
        ) : (
          <ul className="fb-admin-list">
            {reports.map(({ report, content, hidden }) => (
              <li key={report.id}>
                <article className="fb-community-card">
                  <p>
                    <strong>{report.reason}</strong> · submitted{" "}
                    <time dateTime={report.createdAt}>{report.createdAt}</time>
                  </p>
                  <p>{report.details}</p>
                  <blockquote>{content.content}</blockquote>
                  <p>
                    <StatusBadge
                      on={!hidden}
                      label={hidden ? "Hidden" : "Visible"}
                    />{" "}
                    {hidden
                      ? "Content hidden from public feeds"
                      : "Content visible"}
                  </p>
                  <div className="fb-admin-actions">
                    {!hidden && (
                      <button
                        type="button"
                        onClick={() =>
                          props.onModerate(
                            report.id,
                            "hide",
                            "Hidden after moderator review",
                          )
                        }
                      >
                        Hide content
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        props.onModerate(
                          report.id,
                          "dismiss",
                          "Dismissed after moderator review",
                        )
                      }
                    >
                      Dismiss report
                    </button>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
      {props.messageReports.length > 0 && (
        <SectionCard
          id="fb-admin-post-office"
          title="Reported private Post Office notes"
        >
          <ul className="fb-admin-list">
            {props.messageReports.map((report) => (
              <li key={report.id}>
                <article className="fb-community-card">
                  <p>
                    <strong>{report.reason}</strong> · {report.details}
                  </p>
                  <blockquote>{report.content}</blockquote>
                  <p>
                    Reported by recipient {report.recipientPlayerId}; sender{" "}
                    {report.senderPlayerId}
                  </p>
                  <div className="fb-admin-actions">
                    <button
                      type="button"
                      onClick={() =>
                        props.onModerateMessage(
                          report.id,
                          "remove",
                          "Removed after recipient report review",
                        )
                      }
                    >
                      Remove note
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        props.onModerateMessage(
                          report.id,
                          "dismiss",
                          "Dismissed after recipient report review",
                        )
                      }
                    >
                      Dismiss report
                    </button>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
      <SectionCard
        id="fb-admin-audit"
        title="Recent audit events"
        hint="Moderation actions taken by staff."
      >
        {props.audit.length > 0 && (
          <Searchable
            label="Find an event"
            value={findAudit}
            set={setFindAudit}
          />
        )}
        {props.audit.length === 0 ? (
          <p>No administrative actions recorded.</p>
        ) : audit.length === 0 ? (
          <p>No events match.</p>
        ) : (
          <ol className="fb-admin-list">
            {audit.map((event) => (
              <li key={event.id}>
                <strong>{event.action}</strong> · {event.target} ·{" "}
                {event.reason} ·{" "}
                <time dateTime={event.timestamp}>{event.timestamp}</time>
              </li>
            ))}
          </ol>
        )}
      </SectionCard>
      {props.wishTools}
      {props.santaReports}
      {props.gameHistory && (
        <SectionCard
          id="fb-ops-history"
          title="Change history"
          hint="Every change to the village, quests, events and shops, with who made it and why."
        >
          {props.gameHistory}
        </SectionCard>
      )}
    </>
  );
}

function OverviewSection(props: {
  onSelect: (path: string) => void;
  game: GameOverview | null;
  isAdmin: boolean;
  pending: number;
  audit: readonly AdminAuditEvent[];
}) {
  const { game } = props;
  const entries = activityFrom(
    game?.history ?? [],
    props.audit,
    (section, id) =>
      section === "items"
        ? game?.items.find((i) => i.id === id)?.name
        : undefined,
  );
  const village = game?.village;
  const showing = game
    ? Object.values(game.settings.announcements).filter((n) => n.enabled).length
    : 0;
  const jump = (path: string) => (e: React.MouseEvent<HTMLAnchorElement>) =>
    select(e, path, props.onSelect);
  return (
    <div className="fb-admin-dash">
      <ul className="fb-admin-stats" aria-label="Community at a glance">
        <li className="fb-admin-stat" data-tone={props.pending ? "warn" : "ok"}>
          <span className="fb-admin-stat__label">Pending reports</span>
          <strong className="fb-admin-stat__value">{props.pending}</strong>
          <span className="fb-admin-stat__note">
            {props.pending === 0
              ? "Nothing is waiting for review."
              : `report${props.pending === 1 ? "" : "s"} waiting for review.`}
          </span>
          <a href="/admin/moderation" onClick={jump("/admin/moderation")}>
            Open moderation
          </a>
        </li>
        {props.isAdmin && village && (
          <>
            <li className="fb-admin-stat">
              <span className="fb-admin-stat__label">Village stage</span>
              <strong className="fb-admin-stat__value">
                Stage {village.stage}
              </strong>
              <span className="fb-admin-stat__note">
                {STAGE_NAMES[village.stage - 1]} ·{" "}
                <StatusBadge
                  on={village.mode === "automatic"}
                  label={
                    village.mode === "manual" ? "Manual override" : "Automatic"
                  }
                />
              </span>
              <a href="/admin/village" onClick={jump("/admin/village")}>
                Open village controls
              </a>
            </li>
            <li className="fb-admin-stat">
              <span className="fb-admin-stat__label">
                Village Snowflakes spent
              </span>
              <strong className="fb-admin-stat__value">
                {village.communityLevel ?? "—"}
              </strong>
              <span className="fb-admin-stat__note">
                {village.nextStageAt
                  ? `Next stage at ${village.nextStageAt.toLocaleString()}`
                  : "Highest stage earned"}
              </span>
            </li>
            <li className="fb-admin-stat" data-tone="ok">
              <span className="fb-admin-stat__label">Village availability</span>
              <strong className="fb-admin-stat__value">All open</strong>
              <span className="fb-admin-stat__note">
                Every place, shop and activity is open to all players. {showing}{" "}
                announcement{showing === 1 ? "" : "s"} showing.
              </span>
              <a href="/admin/events" onClick={jump("/admin/events")}>
                Open events
              </a>
            </li>
          </>
        )}
      </ul>
      <SectionCard id="fb-ov-recent" title="Recent admin activity">
        <ActivityFeed entries={entries} preview={5} />
      </SectionCard>
    </div>
  );
}

/** One page of game controls: the reason bar, then that page's cards. */
function GameWorkspace(props: {
  api: GameApi;
  section: AdminSectionId;
  extra?: ReactNode;
}) {
  const ops = useGameOps(props.api);
  const { game } = ops;
  if (!game)
    return (
      <p role="status">{ops.notice?.text ?? "Loading game operations…"}</p>
    );
  return (
    <section className="fb-admin-ops" aria-label="Game operations">
      <ReasonBar
        reason={ops.reason}
        setReason={ops.setReason}
        notice={ops.notice}
      />
      {props.section === "village" && (
        <VillageSection
          game={game}
          save={ops.save}
          needReason={ops.needReason}
          onPreview={previewStage}
        />
      )}
      {props.section === "gameplay" && (
        <GameplaySection game={game} save={ops.save} />
      )}
      {props.section === "events" && (
        <EventsSection game={game} save={ops.save} />
      )}
      {props.section === "shops" && (
        <ShopsSection game={game} save={ops.save} />
      )}
      {props.extra}
    </section>
  );
}

/** For the moderation page and the overview: reads the game settings only. */
function useGameReadOnly(api: (CommunityApi & Partial<GameApi>) | null) {
  const [game, setGame] = useState<GameOverview | null>(null);
  useEffect(() => {
    let active = true;
    if (api?.getGame)
      void api
        .getGame()
        .then((g) => active && setGame(g))
        .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [api]);
  return game;
}

/** The moderation page on its own, inside the shell (used by tests). */
export function AdminPanel(props: {
  path: string;
  roles: readonly string[];
  reports: readonly ModerationQueueItem[];
  messageReports: readonly PostOfficeMessageReport[];
  audit: readonly AdminAuditEvent[];
  secretSantaEnabled: boolean;
  actionError: string | null;
  onModerate: (
    reportId: string,
    action: ModerationAction,
    reason: string,
  ) => void;
  onModerateMessage: (
    reportId: string,
    action: "remove" | "dismiss",
    reason: string,
  ) => void;
}) {
  return (
    <AdminShell path={props.path} roles={props.roles}>
      <ModerationSection {...props} />
    </AdminShell>
  );
}

export function AdminScreen(props: {
  api: CommunityApi;
  optionalApi: OptionalFeatureApi;
  optionalFeatures: OptionalFeatureFlags;
  path: string;
}) {
  const [roles, setRoles] = useState<string[]>([]);
  const [reports, setReports] = useState<ModerationQueueItem[]>([]);
  const [audit, setAudit] = useState<AdminAuditEvent[]>([]);
  const [messageReports, setMessageReports] = useState<
    PostOfficeMessageReport[]
  >([]);
  const [status, setStatus] = useState<
    "loading" | "ready" | "denied" | "error"
  >("loading");
  const [error, setError] = useState<string | null>(null);
  // Pages switch in place: a changed app path would close the open surface.
  const [current, setCurrent] = useState(props.path);
  useEffect(() => setCurrent(props.path), [props.path]);
  const navigate = (path: string) => setCurrent(path);
  const isAdmin = roles.includes("admin");
  const section: AdminSection = sectionForPath(current);
  const gameApi =
    isAdmin && props.api.getGame ? (props.api as CommunityApi & GameApi) : null;
  const game = useGameReadOnly(
    gameApi && (section.id === "overview" || section.id === "moderation")
      ? gameApi
      : null,
  );

  async function load() {
    setStatus("loading");
    setError(null);
    try {
      const [context, queue, events, privateReports] = await Promise.all([
        props.api.getAdminContext(),
        props.api.getModerationQueue(),
        props.api.getAuditEvents(),
        props.optionalFeatures.postOffice
          ? props.optionalApi.getMessageReports()
          : Promise.resolve([]),
      ]);
      setRoles(context.roles);
      setReports(queue);
      setAudit(events);
      setMessageReports(privateReports);
      setStatus("ready");
    } catch (cause) {
      if (
        cause instanceof ApiRequestError &&
        cause.code === "STAFF_ROLE_REQUIRED"
      ) {
        setStatus("denied");
      } else {
        setError(
          cause instanceof Error ? cause.message : "Admin data unavailable.",
        );
        setStatus("error");
      }
    }
  }

  useEffect(() => {
    void load();
  }, [props.api]);

  async function act(run: () => Promise<unknown>, failure: string) {
    setError(null);
    try {
      await run();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : failure);
    }
  }

  if (status === "loading")
    return <LoadingState label="Loading admin workspace…" />;
  if (status === "denied") {
    return (
      <AccessDeniedScreen
        title="Staff access required"
        message="This workspace is available only to authorized moderators and administrators."
      />
    );
  }
  if (status === "error") {
    return (
      <ErrorState
        message={error ?? "Admin data unavailable."}
        onRetry={() => void load()}
      />
    );
  }

  const pending = reports.length + messageReports.length;
  let body: ReactNode;
  if (section.adminOnly && !isAdmin) {
    body = (
      <p role="alert" className="fb-inline-error">
        This page is for administrators. Moderators can use Overview and
        Moderation.
      </p>
    );
  } else if (section.id === "overview") {
    body = (
      <OverviewSection
        onSelect={navigate}
        game={game}
        isAdmin={isAdmin}
        pending={pending}
        audit={audit}
      />
    );
  } else if (section.id === "moderation") {
    body = (
      <ModerationSection
        reports={reports}
        messageReports={messageReports}
        audit={audit}
        actionError={error}
        onModerate={(reportId, action, reason) =>
          void act(
            () => props.api.moderate(reportId, action, reason),
            "Moderation action failed.",
          )
        }
        onModerateMessage={(reportId, action, reason) =>
          void act(
            () => props.optionalApi.moderateMessage(reportId, action, reason),
            "Moderation action failed.",
          )
        }
        gameHistory={game ? <GameHistory game={game} /> : undefined}
        wishTools={
          <>
            <RewardHolds api={props.api} />
            <WishModeration api={props.api} />
          </>
        }
        santaReports={
          props.optionalFeatures.secretSanta ? (
            <SecretSantaReports api={props.optionalApi} />
          ) : undefined
        }
      />
    );
  } else if (gameApi) {
    body = (
      <GameWorkspace
        api={gameApi}
        section={section.id}
        extra={
          section.id === "events" && props.optionalFeatures.secretSanta ? (
            <SecretSantaControls api={props.optionalApi} />
          ) : undefined
        }
      />
    );
  } else {
    body = <p>Game controls are not available here.</p>;
  }

  return (
    <AdminShell
      path={current}
      roles={roles}
      onSelect={navigate}
      badges={{ moderation: pending }}
    >
      {body}
    </AdminShell>
  );
}
