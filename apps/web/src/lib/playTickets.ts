import { ApiRequestError } from "./api.js";

type Kind = "activity" | "daily_quest";
type Start = (
  kind: Kind,
  id: string,
) => Promise<{ ticket: string; minSeconds: number }>;

const RETRY_CODES = ["PLAY_TICKET_EXPIRED", "PLAY_TICKET_USED"];
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * The one-time ticket that proves a card was opened before its reward is
 * claimed. Opening a card asks for one; claiming waits until the minimum play
 * time has passed and sends it. If there is none (an older server, or the
 * request failed) the claim just goes without, and the server decides.
 */
export function createPlayTickets(start: Start) {
  const held = new Map<string, { ticket: string; readyAt: number }>();
  const key = (kind: Kind, id: string) => `${kind}:${id}`;

  async function open(kind: Kind, id: string): Promise<void> {
    try {
      const { ticket, minSeconds } = await start(kind, id);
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
      return run(ticket ? { "x-play-ticket": ticket } : {});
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
