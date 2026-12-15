import { SantaEnvelope } from "../keepsakes/SantaEnvelope.js";
import vine from "../keepsakes/art/vine.webp";
import { useEffect, useState } from "react";
import type {
  CottageVisit,
  KitchenSnapshot,
  PostOfficeMessage,
  SecretSantaAssignment,
} from "@frostbound/contracts";
import { Button } from "../../components/ui/Button.js";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../components/ui/States.js";
import type { OptionalFeatureApi } from "./api.js";
import { cottageStore } from "../cottage/store.js";

function messageOf(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "The request could not be completed.";
}

export function PostOfficeScreen(props: {
  api: OptionalFeatureApi;
  playerId: string;
}) {
  const [messages, setMessages] = useState<PostOfficeMessage[]>([]);
  const [blocks, setBlocks] = useState<string[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    setStatus("loading");
    setError(null);
    try {
      const [inbox, blocked] = await Promise.all([
        props.api.getMessages(),
        props.api.getBlocks(),
      ]);
      setMessages(inbox);
      setBlocks(blocked);
      setStatus("ready");
    } catch (cause) {
      setError(messageOf(cause));
      setStatus("error");
    }
  }

  useEffect(() => {
    void load();
  }, [props.api]);

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const recipientPlayerId = data.get("recipientPlayerId");
    const content = data.get("content");
    if (typeof recipientPlayerId !== "string" || typeof content !== "string")
      return;
    setError(null);
    setNotice(null);
    try {
      await props.api.sendMessage({
        recipientPlayerId: recipientPlayerId.trim(),
        content,
        giftTokens: 0,
        idempotencyKey: crypto.randomUUID(),
      });
      form.reset();
      setNotice(
        "Your note was delivered to the recipient's private Post Office.",
      );
      await load();
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  async function block(playerId: string) {
    setError(null);
    try {
      setBlocks(await props.api.addBlock(playerId));
      setNotice(
        "This player is blocked. They cannot send notes or be matched to you.",
      );
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  async function report(
    event: React.FormEvent<HTMLFormElement>,
    messageId: string,
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const reason = data.get("reason");
    const details = data.get("details");
    if (typeof reason !== "string" || typeof details !== "string") return;
    setError(null);
    try {
      await props.api.reportMessage(
        messageId,
        reason as "spam" | "harassment" | "unsafe" | "other",
        details,
      );
      form.reset();
      setNotice("The reported note was sent to moderators for review.");
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  async function unblock(playerId: string) {
    setError(null);
    try {
      setBlocks(await props.api.removeBlock(playerId));
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  if (status === "loading")
    return <LoadingState label="Opening the Post Office…" />;
  if (status === "error")
    return (
      <ErrorState
        message={error ?? "Post Office unavailable."}
        onRetry={() => void load()}
      />
    );
  return (
    <section className="fb-page fb-optional-page">
      <header>
        <p className="fb-eyebrow">Optional · enabled by event organizers</p>
        <h1 className="fb-page-title">Village Post Office</h1>
        <p className="fb-page-description">
          Notes are private to the sender and recipient. Blocks are enforced by
          the server.
        </p>
      </header>
      {notice && (
        <p role="status" className="fb-notice">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="fb-inline-error">
          {error}
        </p>
      )}
      <form className="fb-optional-form" onSubmit={(event) => void send(event)}>
        <label>
          Recipient player ID
          <input name="recipientPlayerId" required maxLength={64} />
        </label>
        <label>
          Note
          <textarea name="content" required maxLength={500} rows={4} />
        </label>
        <Button type="submit">Send private note</Button>
      </form>
      <section>
        <h2>Notes sent and received</h2>
        {messages.length === 0 ? (
          <EmptyState
            title="No notes yet"
            message="Notes appear only for their sender and recipient."
          />
        ) : (
          <ul className="fb-optional-list">
            {messages.map((message) => {
              const incoming = message.recipientPlayerId === props.playerId;
              const otherPlayer = incoming
                ? message.senderPlayerId
                : message.recipientPlayerId;
              return (
                <li key={message.id}>
                  <article className="fb-community-card">
                    <p>
                      {incoming ? "From" : "To"} player {otherPlayer}
                    </p>
                    <p>{message.content}</p>
                    <time dateTime={message.createdAt}>
                      {message.createdAt}
                    </time>
                    {incoming && (
                      <div className="fb-optional-actions">
                        {!blocks.includes(otherPlayer) && (
                          <Button
                            variant="secondary"
                            onClick={() => void block(otherPlayer)}
                          >
                            Block sender
                          </Button>
                        )}
                        <form
                          onSubmit={(event) => void report(event, message.id)}
                        >
                          <label>
                            <span className="fb-sr-only">Report reason</span>
                            <select name="reason" aria-label="Report reason">
                              <option value="spam">Spam</option>
                              <option value="harassment">Harassment</option>
                              <option value="unsafe">Unsafe</option>
                              <option value="other">Other</option>
                            </select>
                          </label>
                          <label>
                            <span className="fb-sr-only">Report details</span>
                            <input
                              name="details"
                              required
                              minLength={3}
                              maxLength={500}
                              aria-label="Report details"
                            />
                          </label>
                          <Button type="submit" variant="secondary">
                            Report note
                          </Button>
                        </form>
                      </div>
                    )}
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section>
        <h2>Blocked players</h2>
        {blocks.length === 0 ? (
          <p>No players blocked.</p>
        ) : (
          <ul className="fb-optional-list">
            {blocks.map((playerId) => (
              <li key={playerId}>
                Player {playerId}{" "}
                <Button
                  variant="secondary"
                  onClick={() => void unblock(playerId)}
                >
                  Unblock
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}

export function SecretSantaScreen({ api }: { api: OptionalFeatureApi }) {
  const [assignment, setAssignment] = useState<SecretSantaAssignment | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setAssignment(await api.getSantaAssignment());
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [api]);

  async function setOptIn(optedIn: boolean) {
    setError(null);
    try {
      setAssignment(await api.setSantaOptIn(optedIn));
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  if (loading)
    return <LoadingState label="Checking Secret Santa participation…" />;
  if (error && !assignment)
    return <ErrorState message={error} onRetry={() => void load()} />;
  return (
    <section className="fb-keep fb-santa" aria-labelledby="santa-title">
      <h1 id="santa-title" className="fb-keep__ribbon">
        For Your Eyes Only
      </h1>
      <p className="fb-page-description">
        Participation is opt-in. Assignments are visible only to you and are
        never matched against your block list.
      </p>
      {error && (
        <p role="alert" className="fb-inline-error">
          {error}
        </p>
      )}
      <div className="fb-santa__stage">
        <p role="status">
          {assignment?.optedIn
            ? "You are opted in."
            : "You are not participating."}
        </p>
        <img className="fb-keep__vine" src={vine} alt="" />
        <SantaEnvelope recipient={assignment?.recipientPlayerId ?? null} />
        <div className="fb-santa__actions">
          <button
            type="button"
            onClick={() => void setOptIn(true)}
            disabled={assignment?.optedIn}
          >
            Opt in
          </button>
          <button
            type="button"
            onClick={() => void setOptIn(false)}
            disabled={!assignment?.optedIn}
          >
            Opt out
          </button>
        </div>
      </div>
    </section>
  );
}

export function KitchenScreen({ api }: { api: OptionalFeatureApi }) {
  const [snapshot, setSnapshot] = useState<KitchenSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setSnapshot(await api.getKitchen());
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [api]);

  async function contribute() {
    setError(null);
    try {
      setSnapshot(
        await api.contributeKitchen(
          `kitchen_${crypto.randomUUID().replaceAll("-", "")}`,
        ),
      );
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  if (loading) return <LoadingState label="Preparing the shared Kitchen…" />;
  if (error && !snapshot)
    return <ErrorState message={error} onRetry={() => void load()} />;
  const recipe = snapshot?.recipes[0];
  return (
    <section className="fb-page fb-optional-page">
      <header>
        <p className="fb-eyebrow">Optional · enabled by event organizers</p>
        <h1 className="fb-page-title">Community Kitchen</h1>
        <p className="fb-page-description">
          Each contribution costs 1 snowflake and does not raise your level.
        </p>
      </header>
      {error && (
        <p role="alert" className="fb-inline-error">
          {error}
        </p>
      )}
      {recipe && (
        <article className="fb-community-card">
          <h2>{recipe.title}</h2>
          <p>
            Community progress: {recipe.contributed} / {recipe.goal}
          </p>
          <p>Your snowflakes: {snapshot?.snowflakeBalance ?? 0}</p>
          <p>Your contributions: {recipe.personalContributions}</p>
          <Button
            onClick={() => void contribute()}
            disabled={
              (snapshot?.snowflakeBalance ?? 0) < recipe.contributionCost ||
              recipe.contributed >= recipe.goal
            }
          >
            Give 1 snowflake
          </Button>
        </article>
      )}
    </section>
  );
}

export function CottageVisitScreen({
  api,
  onVisit,
}: {
  api: OptionalFeatureApi;
  onVisit: () => void;
}) {
  const [playerId, setPlayerId] = useState("");
  const [visit, setVisit] = useState<CottageVisit | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setVisit(null);
    try {
      setVisit(await api.getCottageVisit(playerId.trim()));
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  return (
    <section className="fb-page fb-optional-page">
      <header>
        <p className="fb-eyebrow">Optional · enabled by event organizers</p>
        <h1 className="fb-page-title">Visit a cottage</h1>
        <p className="fb-page-description">
          Visits show only the player's public profile and fixed-anchor cottage
          configuration. Inventory and diary content remain private.
        </p>
      </header>
      <form className="fb-optional-form" onSubmit={(event) => void load(event)}>
        <label>
          Player ID
          <input
            value={playerId}
            onChange={(event) => setPlayerId(event.currentTarget.value)}
            required
            maxLength={64}
          />
        </label>
        <Button type="submit">Visit cottage</Button>
      </form>
      {error && (
        <p role="alert" className="fb-inline-error">
          {error}
        </p>
      )}
      {visit && (
        <article className="fb-community-card">
          <h2>{visit.player.displayNameOrAlias}&apos;s cottage</h2>
          <p>Only public profile information is shown.</p>
          <Button
            onClick={() => {
              cottageStore.set({
                owner: {
                  playerId: visit.player.id,
                  name: visit.player.displayNameOrAlias,
                },
                config: visit.cottage,
                inside: false,
              });
              onVisit();
            }}
          >
            Walk up to the cottage
          </Button>
        </article>
      )}
    </section>
  );
}
