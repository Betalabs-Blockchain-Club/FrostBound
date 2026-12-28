import { ApiRequestError } from "./api.js";
import { startBehaviourWatch } from "./humanSignals.js";

type Kind = "activity" | "daily_quest";
type Start = (
  kind: Kind,
  id: string,
  headers: Record<string, string>,
) => Promise<{ ticket: string; minSeconds: number }>;

interface Options {
  /** Extra request headers, such as what the browser reports about itself. */
  signals?: () => Record<string, string>;
  /** A fresh human-check token, when the server asks for one. */
  humanToken?: () => Promise<string | undefined>;
}

const RETRY_CODES = ["PLAY_TICKET_EXPIRED", "PLAY_TICKET_USED"];
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * The one-time ticket that proves a card was opened before its reward is
 * claimed. Opening a card asks for one; claiming waits until the minimum play
 * time has passed and sends it. If there is none (an older server, or the
 * request failed) the claim just goes without, and the server decides.
 */
export function createPlayTickets(start: Start, options: Options = {}) {
  startBehaviourWatch();
  const held = new Map<string, { ticket: string; readyAt: number }>();
  const key = (kind: Kind, id: string) => `${kind}:${id}`;

  async function open(kind: Kind, id: string): Promise<void> {
    try {
      const signals = options.signals?.() ?? {};
      let given;
      try {
        given = await start(kind, id, signals);
      } catch (error) {
        // The server wants proof of a person first (Cloudflare Turnstile).
        if (
          !(error instanceof ApiRequestError) ||
          error.code !== "HUMAN_CHECK_REQUIRED" ||
          !options.humanToken
        )
          throw error;
        const token = await options.humanToken();
        if (!token) return;
        given = await start(kind, id, { ...signals, "x-human-token": token });
      }
      const { ticket, minSeconds } = given;
      if (typeof ticket !== "string" || !Number.isFinite(minSeconds)) return;
      held.set(key(kind, id), {
        ticket,
        readyAt: Date.now() + minSeconds * 1000 + 250,
      });
    } catch {
      // Not available: the claim goes ahead without a ticket.
    }
  }

  async function take(kind: Kind, id: string): Promise<string | undefined> {
    if (!held.has(key(kind, id))) await open(kind, id);
    const entry = held.get(key(kind, id));
    if (!entry) return undefined;
    held.delete(key(kind, id));
    const wait = entry.readyAt - Date.now();
    if (wait > 0) await sleep(wait);
    return entry.ticket;
  }

  /** Runs a claim with a ticket; a stale one is replaced once. */
  async function claim<T>(
    kind: Kind,
    id: string,
    run: (headers: Record<string, string>) => Promise<T>,
  ): Promise<T> {
    const attempt = async () => {
      const ticket = await take(kind, id);
      return run({
        ...(options.signals?.() ?? {}),
        ...(ticket ? { "x-play-ticket": ticket } : {}),
      });
    };
    try {
      return await attempt();
    } catch (error) {
      if (error instanceof ApiRequestError && RETRY_CODES.includes(error.code))
        return attempt();
      throw error;
    }
  }

  return { open, claim };
}
