import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  SANTA_MESSAGE_MAX_LENGTH,
  SANTA_REPORT_REASONS,
  type SantaMessage,
  type SantaPartner,
  type SantaReportReason,
  type SantaState,
} from "@frostbound/contracts";
import { ErrorState, LoadingState } from "../../components/ui/index.js";
import { ApiRequestError } from "../../lib/api.js";
import { DialogueButton, FrostyDialogue } from "../frosty/FrostyDialogue.js";
import { avatarLook } from "../profile/avatars.js";
import type { OptionalFeatureApi } from "../optional/api.js";
import "../keepsakes/keepsakes.css";
import "./secretSanta.css";

/** Starter greetings, to make the first hello easy. */
export const SUGGESTED_GREETINGS = [
  "Merry Christmas! I'm so glad Santa paired us. 🎄",
  "Warmest winter wishes to you and yours! ❄️",
  "I hope your cocoa is hot and your Christmas is bright. ☕",
  "Happy holidays! What's your favourite part of the village? 🎁",
  "Sending you a snowy hug and a jingle of bells. 🔔",
] as const;

const POLL_MS = 15_000;
const REASON_LABELS: Record<SantaReportReason, string> = {
  spam: "Spam",
  harassment: "Unkind or harassing",
  unsafe: "Unsafe",
  other: "Something else",
};

export function formatSantaTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

/** Messages in time order, one per id: a poll and a send can overlap. */
export function mergeMessages(
  current: readonly SantaMessage[],
  incoming: readonly SantaMessage[],
): SantaMessage[] {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  // The sort is stable, so equal times keep the order they arrived in.
  return [...byId.values()].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
}

export const messageLength = (text: string) => [...text].length;

function messageOf(error: unknown): string {
  return error instanceof ApiRequestError
    ? error.message
    : "Something went wrong. Please try again";
}

function AvatarFace({
  partner,
  large,
}: {
  partner: SantaPartner;
  large?: boolean;
}) {
  const look = avatarLook(partner.avatarId);
  return (
    <span
      className={`fb-ss-avatar${large ? " fb-ss-avatar--large" : ""}`}
      role="img"
      aria-label={`${partner.displayName}'s avatar: ${look.label}`}
    >
      {look.symbol}
    </span>
  );
}

/** Falling snow and a warm glow behind the card; purely decorative. */
function Atmosphere() {
  return (
    <div className="fb-ss-atmosphere" aria-hidden="true">
      {Array.from({ length: 14 }, (_, index) => (
        <span
          key={index}
          className="fb-ss-flake"
          style={{ ["--i" as string]: index }}
        >
          ❄
        </span>
      ))}
    </div>
  );
}

/** Everything a player sees before they are paired. */
export function SantaWaitingCard(props: {
  santa: SantaState;
  busy: boolean;
  error: string | null;
  onJoin: () => void;
  onLeave: () => void;
}) {
  const { santa } = props;
  const copy = {
    closed: {
      title: "Santa's list is closed for now",
      text: "The elves aren't taking new names at the moment. Keep an eye on the village noticeboard: the sack opens when organizers are ready.",
    },
    open: {
      title: "Add your name to Santa's list",
      text: "Join in and you'll be paired with one other villager for the season. You'll be able to trade warm Christmas messages that only the two of you can read.",
    },
    registered: {
      title: "You're on Santa's list! 🎅",
      text: "Your name is written down. When registration closes, the elves will pair everyone up. Check back soon: your partner will be waiting here.",
    },
    waiting: {
      title: "Waiting for a partner to join you",
      text: "Everyone else has been paired and there's one more name than partners, so you're next in line. As soon as another villager joins and the elves run the pairing again, you'll be matched. Nothing else to do: just check back later.",
    },
    paired: { title: "", text: "" },
  }[santa.status];
  return (
    <section className="fb-ss-card" aria-labelledby="fb-ss-wait-title">
      <h2 id="fb-ss-wait-title" className="fb-ss-card__title">
        {copy.title}
      </h2>
      <p className="fb-ss-card__text">{copy.text}</p>
      {props.error && (
        <p role="alert" className="fb-inline-error">
          {props.error}
        </p>
      )}
      <div className="fb-ss-card__actions">
        {santa.status === "open" && (
          <button type="button" disabled={props.busy} onClick={props.onJoin}>
            {props.busy ? "Adding your name…" : "Join Secret Santa"}
          </button>
        )}
        {(santa.status === "registered" || santa.status === "waiting") && (
          <button type="button" disabled={props.busy} onClick={props.onLeave}>
            {props.busy ? "One moment…" : "Take my name off the list"}
          </button>
        )}
      </div>
    </section>
  );
}

/** One message on the page. Pure, so it can be rendered without a browser. */
export function SantaMessageCard(props: {
  message: SantaMessage;
  onReport?: (() => void) | undefined;
  children?: ReactNode;
}) {
  const { message } = props;
  const received = !message.mine;
  return (
    <li
      className={`fb-ss-msg ${received ? "fb-ss-msg--received" : "fb-ss-msg--mine"}${
        message.removed ? " is-removed" : ""
      }`}
    >
      <AvatarFace partner={message.sender} />
      <article className="fb-ss-msg__paper">
        <header className="fb-ss-msg__head">
          <strong>{message.mine ? "You" : message.sender.displayName}</strong>
          <time dateTime={message.createdAt}>
            {formatSantaTime(message.createdAt)}
          </time>
        </header>
        {message.removed ? (
          <p className="fb-ss-msg__text fb-ss-msg__text--removed">
            A moderator removed this message.
          </p>
        ) : (
          <p className="fb-ss-msg__text">{message.content}</p>
        )}
        {received && !message.removed && props.onReport && (
          <button type="button" className="fb-ss-link" onClick={props.onReport}>
            Report
          </button>
        )}
        {props.children}
      </article>
    </li>
  );
}

export interface ConversationProps {
  partner: SantaPartner;
  messages: readonly SantaMessage[];
  loading: boolean;
  loadError: string | null;
  draft: string;
  sending: boolean;
  sendError: string | null;
  showCard: boolean;
  reporting: string | null;
  reportNotice: string | null;
  onDraft: (text: string) => void;
  onSend: () => void;
  onRetry: () => void;
  onCloseCard: () => void;
  onReport: (messageId: string | null) => void;
  onSubmitReport: (messageId: string, reason: SantaReportReason) => void;
  /** The scrolling message list, so the page can follow new messages. */
  threadRef?: RefObject<HTMLElement | null>;
}

/** The paired view. Everything arrives as props. */
export function SantaConversationView(props: ConversationProps) {
  const { partner } = props;
  const length = messageLength(props.draft);
  const tooLong = length > SANTA_MESSAGE_MAX_LENGTH;
  const canSend = !props.sending && length > 0 && !tooLong;
  const reasonRef = useRef<HTMLSelectElement>(null);

  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && canSend) {
      event.preventDefault();
      props.onSend();
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (canSend) props.onSend();
  };

  return (
    <div className="fb-ss-paired">
      <section className="fb-ss-partner" aria-labelledby="fb-ss-partner-title">
        <AvatarFace partner={partner} large />
        <div>
          <p className="fb-ss-eyebrow">Your Secret Santa partner</p>
          <h2 id="fb-ss-partner-title" className="fb-ss-partner__name">
            {partner.displayName}
          </h2>
          <p className="fb-ss-partner__text">
            Santa's elves have paired you two for the season. Only the two of
            you can read these messages, so send something warm.
          </p>
        </div>
      </section>

      {props.showCard && (
        <figure className="fb-ss-greeting" role="status">
          <span className="fb-ss-greeting__holly" aria-hidden="true">
            🎄 ❄ 🎁
          </span>
          <figcaption>
            <strong>A Christmas card is on its way!</strong>
            <span>
              Your first message to {partner.displayName} has been tucked into a
              card and sent over the snow.
            </span>
          </figcaption>
          <button
            type="button"
            className="fb-ss-link"
            onClick={props.onCloseCard}
          >
            Close
          </button>
        </figure>
      )}

      <section
        aria-label="Messages"
        className="fb-ss-thread"
        ref={props.threadRef}
      >
        {props.loading ? (
          <LoadingState label="Fetching your messages…" />
        ) : props.loadError && props.messages.length === 0 ? (
          <ErrorState message={props.loadError} onRetry={props.onRetry} />
        ) : props.messages.length === 0 ? (
          <div className="fb-ss-empty">
            <p>
              <strong>No messages yet.</strong> Be the first to say hello to{" "}
              {partner.displayName}! Pick a greeting below or write your own.
            </p>
          </div>
        ) : (
          <ol className="fb-ss-list">
            {props.messages.map((message) => (
              <SantaMessageCard
                key={message.id}
                message={message}
                onReport={() => props.onReport(message.id)}
              >
                {props.reporting === message.id && (
                  <form
                    className="fb-ss-report"
                    onSubmit={(event) => {
                      event.preventDefault();
                      props.onSubmitReport(
                        message.id,
                        (reasonRef.current?.value ??
                          "other") as SantaReportReason,
                      );
                    }}
                  >
                    <label>
                      What's wrong with this message?
                      <select ref={reasonRef} defaultValue="harassment">
                        {SANTA_REPORT_REASONS.map((reason) => (
                          <option key={reason} value={reason}>
                            {REASON_LABELS[reason]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="fb-ss-report__actions">
                      <button type="submit">Send report</button>
                      <button
                        type="button"
                        onClick={() => props.onReport(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </SantaMessageCard>
            ))}
          </ol>
        )}
        {props.reportNotice && (
          <p role="status" className="fb-ss-notice">
            {props.reportNotice}
          </p>
        )}
      </section>

      <form className="fb-ss-composer" onSubmit={submit}>
        <p className="fb-ss-eyebrow" id="fb-ss-suggest">
          Need a way to begin?
        </p>
        <ul className="fb-ss-suggestions" aria-labelledby="fb-ss-suggest">
          {SUGGESTED_GREETINGS.map((greeting) => (
            <li key={greeting}>
              <button
                type="button"
                onClick={() => props.onDraft(greeting)}
                disabled={props.sending}
              >
                {greeting}
              </button>
            </li>
          ))}
        </ul>
        <label className="fb-ss-label" htmlFor="fb-ss-draft">
          Your message to {partner.displayName}
        </label>
        <textarea
          id="fb-ss-draft"
          className="fb-ss-input"
          rows={3}
          value={props.draft}
          placeholder="Write something warm…"
          disabled={props.sending}
          onChange={(event) => props.onDraft(event.target.value)}
          onKeyDown={onKey}
          aria-describedby="fb-ss-count"
          aria-invalid={tooLong || undefined}
        />
        <div className="fb-ss-composer__row">
          <span
            id="fb-ss-count"
            className={`fb-ss-count${tooLong ? " is-over" : ""}`}
          >
            {length} / {SANTA_MESSAGE_MAX_LENGTH}
          </span>
          <button type="submit" disabled={!canSend}>
            {props.sending ? "Sending…" : "Send with love"}
          </button>
        </div>
        {props.sendError && (
          <p role="alert" className="fb-inline-error">
            {props.sendError}
          </p>
        )}
      </form>
    </div>
  );
}

const INTRO_KEY = "frostbound.santa.introSeen";
const introSeen = () => {
  try {
    return window.localStorage.getItem(INTRO_KEY) === "1";
  } catch {
    return false;
  }
};

function Conversation({
  api,
  partner,
}: {
  api: OptionalFeatureApi;
  partner: SantaPartner;
}) {
  const [messages, setMessages] = useState<SantaMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [showCard, setShowCard] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);
  const [reportNotice, setReportNotice] = useState<string | null>(null);
  const [intro, setIntro] = useState(() => !introSeen());
  const cursor = useRef<string | null>(null);
  const thread = useRef<HTMLElement>(null);
  const shown = useRef(0);

  const fetchMessages = useCallback(
    async (initial: boolean) => {
      try {
        const list = await api.getSantaMessages(cursor.current);
        if (list.cursor) cursor.current = list.cursor;
        if (list.messages.length > 0)
          setMessages((current) => mergeMessages(current, list.messages));
        setLoadError(null);
      } catch (error) {
        // A failed background refresh is quiet; the first load is not.
        if (initial) setLoadError(messageOf(error));
      } finally {
        if (initial) setLoading(false);
      }
    },
    [api],
  );

  useEffect(() => {
    cursor.current = null;
    setMessages([]);
    setLoading(true);
    void fetchMessages(true);
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "hidden") void fetchMessages(false);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [fetchMessages]);

  // Follow a new message inside the list only: opening the page, or a
  // refresh with nothing new, must not move the player away from the top.
  useEffect(() => {
    if (messages.length > shown.current && shown.current > 0 && thread.current)
      thread.current.scrollTop = thread.current.scrollHeight;
    shown.current = messages.length;
  }, [messages.length]);

  const send = async () => {
    setSending(true);
    setSendError(null);
    try {
      const result = await api.sendSantaMessage(draft);
      setMessages((current) => mergeMessages(current, [result.message]));
      setDraft("");
      if (result.first) setShowCard(true);
    } catch (error) {
      setSendError(messageOf(error));
    } finally {
      setSending(false);
    }
  };

  const submitReport = async (messageId: string, reason: SantaReportReason) => {
    try {
      await api.reportSantaMessage(messageId, reason, "");
      setReporting(null);
      setReportNotice("Thank you. A moderator will take a look.");
    } catch (error) {
      setReportNotice(messageOf(error));
    }
  };

  return (
    <>
      {intro && (
        <FrostyDialogue
          label="Frosty introduces your Secret Santa partner"
          className="fb-ss-frosty"
          variant="standard"
          mood="welcoming"
          eyebrow="Secret Santa"
          title={`Frosty says: meet ${partner.displayName}!`}
          lead={`Santa has paired you with ${partner.displayName}. Say hello! A kind word is the best gift in the village, and it costs no Snowflakes.`}
          actions={
            <DialogueButton
              seal
              onClick={() => {
                try {
                  window.localStorage.setItem(INTRO_KEY, "1");
                } catch {
                  /* it will simply show again */
                }
                setIntro(false);
              }}
            >
              Lovely
            </DialogueButton>
          }
        />
      )}
      <SantaConversationView
        partner={partner}
        messages={messages}
        loading={loading}
        loadError={loadError}
        draft={draft}
        sending={sending}
        sendError={sendError}
        showCard={showCard}
        reporting={reporting}
        reportNotice={reportNotice}
        onDraft={setDraft}
        onSend={() => void send()}
        onRetry={() => {
          setLoading(true);
          void fetchMessages(true);
        }}
        onCloseCard={() => setShowCard(false)}
        onReport={(id) => {
          setReportNotice(null);
          setReporting(id);
        }}
        onSubmitReport={(id, reason) => void submitReport(id, reason)}
        threadRef={thread}
      />
    </>
  );
}

export function SecretSantaScreen({ api }: { api: OptionalFeatureApi }) {
  const [santa, setSanta] = useState<SantaState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSanta(await api.getSanta());
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  // Not paired yet: look again now and then, so the pairing appears by itself.
  const waitingForPairing =
    santa?.status === "registered" || santa?.status === "waiting";
  useEffect(() => {
    if (!waitingForPairing) return;
    const timer = window.setInterval(() => {
      api.getSanta().then(setSanta, () => undefined);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [api, waitingForPairing]);

  const act = async (run: () => Promise<SantaState>) => {
    setBusy(true);
    setActionError(null);
    try {
      setSanta(await run());
    } catch (cause) {
      setActionError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="fb-keep fb-ss" aria-labelledby="fb-ss-title">
      <Atmosphere />
      <h1 id="fb-ss-title" className="fb-keep__ribbon">
        For Your Eyes Only
      </h1>
      <p className="fb-ss-lede">
        Two villagers, one season, and a few kind words. Messages here are
        private to you and your partner.
      </p>
      {loading ? (
        <LoadingState label="Checking Santa's list…" />
      ) : error || !santa ? (
        <ErrorState
          message={error ?? "Santa's list could not be opened."}
          onRetry={() => void load()}
        />
      ) : santa.status === "paired" && santa.partner ? (
        <Conversation api={api} partner={santa.partner} />
      ) : (
        <SantaWaitingCard
          santa={santa}
          busy={busy}
          error={actionError}
          onJoin={() => void act(() => api.joinSanta())}
          onLeave={() => void act(() => api.leaveSanta())}
        />
      )}
    </section>
  );
}
