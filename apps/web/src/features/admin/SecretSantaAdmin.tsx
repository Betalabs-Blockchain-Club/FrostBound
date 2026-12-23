import { useCallback, useEffect, useState } from "react";
import type { SantaOverview, SantaReport } from "@frostbound/contracts";
import { ErrorState, LoadingState } from "../../components/ui/States.js";
import { ApiRequestError } from "../../lib/api.js";
import type { OptionalFeatureApi } from "../optional/api.js";
import { Confirm, SectionCard } from "./GameOps.js";

const messageOf = (error: unknown) =>
  error instanceof ApiRequestError
    ? error.message
    : "That did not work. Please try again.";

/** Counts and the three controls. No message text ever appears here. */
export function SecretSantaControls({ api }: { api: OptionalFeatureApi }) {
  const [overview, setOverview] = useState<SantaOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setOverview(await api.getSantaOverview());
      setError(null);
    } catch (cause) {
      setError(messageOf(cause));
    }
  }, [api]);
  useEffect(() => {
    void load();
  }, [load]);

  const run = async (work: () => Promise<string | void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const said = await work();
      if (said) setNotice(said);
      await load();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  };

  const open = overview?.status === "open";
  return (
    <SectionCard
      id="fb-admin-santa"
      tone="global"
      title="Secret Santa"
      hint="Players are paired two by two once registration closes. Existing pairs are never reshuffled; pairing again only matches people who are still waiting."
    >
      {error && (
        <p className="fb-inline-error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {!overview && !error ? (
        <LoadingState label="Counting Santa's list…" />
      ) : overview ? (
        <>
          <dl className="fb-admin-stats" aria-label="Secret Santa counts">
            <div>
              <dt>Registration</dt>
              <dd>
                {overview.status === "none"
                  ? "Not opened yet"
                  : open
                    ? "Open"
                    : "Closed"}
              </dd>
            </div>
            <div>
              <dt>Participants</dt>
              <dd>{overview.participants}</dd>
            </div>
            <div>
              <dt>Pairs</dt>
              <dd>{overview.pairs}</dd>
            </div>
            <div>
              <dt>Paired participants</dt>
              <dd>
                {overview.pairedParticipants} of {overview.participants}
              </dd>
            </div>
            <div>
              <dt>Waiting, unpaired</dt>
              <dd>{overview.unpaired}</dd>
            </div>
            <div>
              <dt>Messages sent</dt>
              <dd>{overview.messages}</dd>
            </div>
            <div>
              <dt>Open reports</dt>
              <dd>{overview.openReports}</dd>
            </div>
          </dl>
          <div className="fb-admin-actions">
            {open ? (
              <Confirm
                label="Close registration"
                question="Stop taking new names? Players already on the list stay on it."
                confirmLabel="Yes, close registration"
                disabled={busy}
                onConfirm={() =>
                  void run(async () => {
                    await api.setSantaRegistration(
                      false,
                      "Organizer closed Secret Santa registration",
                    );
                    return "Registration is closed.";
                  })
                }
              />
            ) : (
              <Confirm
                label={
                  overview.status === "none"
                    ? "Open registration"
                    : "Reopen registration"
                }
                question="Let players add their names to Santa's list?"
                confirmLabel="Yes, open registration"
                disabled={busy}
                onConfirm={() =>
                  void run(async () => {
                    await api.setSantaRegistration(
                      true,
                      "Organizer opened Secret Santa registration",
                    );
                    return "Registration is open.";
                  })
                }
              />
            )}
            <Confirm
              label="Start pairing"
              question={
                open
                  ? "Close registration first: pairing starts once it is closed."
                  : "Pair everyone who is waiting, two by two? Existing pairs stay as they are."
              }
              confirmLabel="Yes, pair them"
              disabled={busy || overview.status === "none" || open}
              onConfirm={() =>
                void run(async () => {
                  const result = await api.runSantaPairing(
                    "Organizer started Secret Santa pairing",
                  );
                  return result.created === 0
                    ? "Nobody new to pair. Everyone who can be paired already is."
                    : `Made ${result.created} new pair${result.created === 1 ? "" : "s"}.`;
                })
              }
            />
          </div>
        </>
      ) : null}
    </SectionCard>
  );
}

/** Reported messages: the only place message text is shown, and only for these. */
export function SecretSantaReports({ api }: { api: OptionalFeatureApi }) {
  const [items, setItems] = useState<SantaReport[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await api.getSantaReports());
      setError(null);
    } catch (cause) {
      setError(messageOf(cause));
    }
  }, [api]);
  useEffect(() => {
    void load();
  }, [load]);

  const act = async (
    id: string,
    action: "dismiss" | "resolve" | "remove_message",
  ) => {
    if (reason.trim().length < 3) {
      setError("Write a short reason first (at least 3 characters).");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.moderateSantaReport(id, action, reason.trim());
      await load();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionCard
      id="fb-admin-santa-reports"
      title="Secret Santa reports"
      hint="Only messages a player reported are shown here. Removing one blanks its text for both players."
    >
      {error && (
        <p className="fb-inline-error" role="alert">
          {error}
        </p>
      )}
      {items === null && !error ? (
        <LoadingState label="Opening the reports…" />
      ) : items === null ? (
        <ErrorState message={error ?? ""} onRetry={() => void load()} />
      ) : items.length === 0 ? (
        <p>No open Secret Santa reports.</p>
      ) : (
        <>
          <label className="fb-admin-field">
            Reason for the action (kept in the audit log)
            <input
              value={reason}
              maxLength={500}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <ul className="fb-admin-list">
            {items.map((item) => (
              <li key={item.id}>
                <p>
                  <strong>{item.reason}</strong>
                  {item.details ? `: ${item.details}` : ""}
                </p>
                <blockquote>
                  {item.removed ? "(removed)" : item.content}
                </blockquote>
                <div className="fb-admin-actions">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void act(item.id, "remove_message")}
                  >
                    Remove message
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void act(item.id, "dismiss")}
                  >
                    Dismiss
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </SectionCard>
  );
}
