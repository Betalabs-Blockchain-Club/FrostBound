import { GameOps, type GameApi } from "./GameOps.js";
import { useEffect, useState } from "react";
import type {
  AdminAuditEvent,
  ModerationAction,
  ModerationQueueItem,
  OptionalFeatureFlags,
  PostOfficeMessageReport,
} from "@frostbound/contracts";
import { ApiRequestError } from "../../lib/api.js";
import { AccessDeniedScreen } from "../app/AppShell.js";
import { ErrorState, LoadingState } from "../../components/ui/States.js";
import type { CommunityApi } from "../community/api.js";
import type { OptionalFeatureApi } from "../optional/api.js";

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
  onDrawSecretSanta: () => void;
}) {
  return (
    <section className="fb-page fb-admin">
      <header className="fb-admin-header">
        <div>
          <p className="fb-eyebrow">Restricted workspace</p>
          <h1 className="fb-page-title">FROSTBOUND Admin</h1>
        </div>
        <p>Signed in with: {props.roles.join(", ")}</p>
      </header>
      <nav className="fb-admin-nav" aria-label="Admin navigation">
        <a
          href="/admin"
          aria-current={props.path === "/admin" ? "page" : undefined}
        >
          Overview
        </a>
        <a
          href="/admin/moderation"
          aria-current={props.path === "/admin/moderation" ? "page" : undefined}
        >
          Moderation
        </a>
        {props.roles.includes("admin") && <a href="/admin/chain">Chain</a>}
      </nav>
      {props.actionError && (
        <p className="fb-inline-error" role="alert">
          {props.actionError}
        </p>
      )}
      <section aria-labelledby="fb-admin-moderation">
        <h2 id="fb-admin-moderation">Public content reports</h2>
        {props.reports.length === 0 ? (
          <p>No reports are awaiting review.</p>
        ) : (
          <ul className="fb-admin-list">
            {props.reports.map(({ report, content, hidden }) => (
              <li key={report.id}>
                <article className="fb-community-card">
                  <p>
                    <strong>{report.reason}</strong> · submitted{" "}
                    <time dateTime={report.createdAt}>{report.createdAt}</time>
                  </p>
                  <p>{report.details}</p>
                  <blockquote>{content.content}</blockquote>
                  <p>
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
      </section>
      <section aria-labelledby="fb-admin-audit">
        <h2 id="fb-admin-audit">Recent audit events</h2>
        {props.audit.length === 0 ? (
          <p>No administrative actions recorded.</p>
        ) : (
          <ol className="fb-admin-list">
            {props.audit.map((event) => (
              <li key={event.id}>
                <strong>{event.action}</strong> · {event.target} ·{" "}
                {event.reason} ·{" "}
                <time dateTime={event.timestamp}>{event.timestamp}</time>
              </li>
            ))}
          </ol>
        )}
      </section>
      {props.messageReports.length > 0 && (
        <section aria-labelledby="fb-admin-post-office">
          <h2 id="fb-admin-post-office">Reported private Post Office notes</h2>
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
        </section>
      )}
      {props.secretSantaEnabled && props.roles.includes("admin") && (
        <section aria-labelledby="fb-admin-santa">
          <h2 id="fb-admin-santa">Secret Santa</h2>
          <p>Run a private matching draw for opted-in participants.</p>
          <button type="button" onClick={props.onDrawSecretSanta}>
            Run Secret Santa draw
          </button>
        </section>
      )}
    </section>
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

  async function moderate(
    reportId: string,
    action: ModerationAction,
    reason: string,
  ) {
    setError(null);
    try {
      await props.api.moderate(reportId, action, reason);
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Moderation action failed.",
      );
    }
  }

  async function moderateMessage(
    reportId: string,
    action: "remove" | "dismiss",
    reason: string,
  ) {
    setError(null);
    try {
      await props.optionalApi.moderateMessage(reportId, action, reason);
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Moderation action failed.",
      );
    }
  }

  async function drawSecretSanta() {
    setError(null);
    try {
      await props.optionalApi.drawSecretSanta(
        "Organizer-approved Secret Santa draw",
      );
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Secret Santa draw failed.",
      );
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
  return (
    <>
      {roles.includes("admin") && props.api.getGame && (
        <section className="fb-admin-ops" aria-label="Game operations">
          <GameOps api={props.api as CommunityApi & GameApi} />
        </section>
      )}
      <AdminPanel
        path={props.path}
        roles={roles}
        reports={reports}
        messageReports={messageReports}
        audit={audit}
        secretSantaEnabled={props.optionalFeatures.secretSanta}
        actionError={error}
        onModerate={(reportId, action, reason) =>
          void moderate(reportId, action, reason)
        }
        onModerateMessage={(reportId, action, reason) =>
          void moderateMessage(reportId, action, reason)
        }
        onDrawSecretSanta={() => void drawSecretSanta()}
      />
    </>
  );
}
