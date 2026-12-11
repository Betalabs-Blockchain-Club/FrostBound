import { useEffect, useState } from "react";
import type {
  CommunityFeedItem,
  CommunityReportReason,
} from "@frostbound/contracts";
import { Button } from "../../components/ui/Button.js";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../components/ui/States.js";
import type { CommunityApi } from "./api.js";

const REPORT_REASONS: readonly CommunityReportReason[] = [
  "spam",
  "harassment",
  "unsafe",
  "other",
];

export function CommunityPanel(props: {
  items: readonly CommunityFeedItem[];
  reportingId: string | null;
  notice: string | null;
  error: string | null;
  onSupport: (wishId: string, supported: boolean) => void;
  onReport: (
    wishId: string,
    reason: CommunityReportReason,
    details: string,
  ) => void;
}) {
  return (
    <section className="fb-page fb-community">
      <header>
        <p className="fb-eyebrow">The village square</p>
        <h1 className="fb-page-title">Community wishes</h1>
        <p className="fb-page-description">
          Only wishes shared publicly appear here. Support a neighbor or report
          a post that needs review.
        </p>
      </header>
      {props.notice && (
        <p className="fb-notice" role="status">
          {props.notice}
        </p>
      )}
      {props.error && (
        <p className="fb-inline-error" role="alert">
          {props.error}
        </p>
      )}
      {props.items.length === 0 ? (
        <EmptyState
          title="No public wishes yet"
          message="Public wishes from the village will appear here."
        />
      ) : (
        <ul className="fb-community-feed">
          {props.items.map((item) => (
            <li key={item.id}>
              <article className="fb-community-card">
                <p className="fb-eyebrow">
                  {item.visibility === "anonymous_public"
                    ? "A neighbor, anonymously"
                    : "A village neighbor"}
                </p>
                <p className="fb-community-card__content">{item.content}</p>
                <div className="fb-community-card__actions">
                  <Button
                    variant="secondary"
                    aria-pressed={item.supportedByMe}
                    onClick={() =>
                      props.onSupport(item.id, !item.supportedByMe)
                    }
                  >
                    {item.supportedByMe ? "Supported" : "Send support"} (
                    {item.supportCount})
                  </Button>
                  <form
                    className="fb-report-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const form = event.currentTarget;
                      const data = new FormData(form);
                      const reason = data.get("reason");
                      const details = data.get("details");
                      if (
                        typeof reason === "string" &&
                        REPORT_REASONS.includes(
                          reason as CommunityReportReason,
                        ) &&
                        typeof details === "string"
                      ) {
                        props.onReport(
                          item.id,
                          reason as CommunityReportReason,
                          details,
                        );
                        form.reset();
                      }
                    }}
                  >
                    <label>
                      <span className="fb-sr-only">Report reason</span>
                      <select name="reason" aria-label="Report reason">
                        {REPORT_REASONS.map((reason) => (
                          <option key={reason} value={reason}>
                            {reason}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span className="fb-sr-only">Report details</span>
                      <input
                        name="details"
                        minLength={3}
                        maxLength={500}
                        required
                        placeholder="Why should this be reviewed?"
                        aria-label="Report details"
                      />
                    </label>
                    <Button
                      type="submit"
                      variant="secondary"
                      disabled={props.reportingId === item.id}
                    >
                      {props.reportingId === item.id ? "Sending…" : "Report"}
                    </Button>
                  </form>
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function CommunityScreen({ api }: { api: CommunityApi }) {
  const [items, setItems] = useState<CommunityFeedItem[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reportingId, setReportingId] = useState<string | null>(null);

  async function load() {
    setStatus("loading");
    setError(null);
    try {
      setItems(await api.getFeed());
      setStatus("ready");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not load the feed.",
      );
      setStatus("error");
    }
  }

  useEffect(() => {
    void load();
  }, [api]);

  async function support(wishId: string, supported: boolean) {
    setError(null);
    try {
      const updated = await api.setSupported(wishId, supported);
      setItems((current) =>
        current.map((item) => (item.id === wishId ? updated : item)),
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not send support.",
      );
    }
  }

  async function report(
    wishId: string,
    reason: CommunityReportReason,
    details: string,
  ) {
    setReportingId(wishId);
    setError(null);
    setNotice(null);
    try {
      await api.reportWish(wishId, reason, details);
      setNotice("Thank you. The report was sent to moderators for review.");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not send report.",
      );
    } finally {
      setReportingId(null);
    }
  }

  if (status === "loading")
    return <LoadingState label="Loading community wishes…" />;
  if (status === "error")
    return (
      <ErrorState
        message={error ?? "Could not load the feed."}
        onRetry={() => void load()}
      />
    );
  return (
    <CommunityPanel
      items={items}
      reportingId={reportingId}
      notice={notice}
      error={error}
      onSupport={(wishId, supported) => void support(wishId, supported)}
      onReport={(wishId, reason, details) =>
        void report(wishId, reason, details)
      }
    />
  );
}
