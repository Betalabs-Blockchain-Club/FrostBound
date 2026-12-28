import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "./api.js";
import { createPlayTickets } from "./playTickets.js";

describe("play tickets", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("sends the ticket from opening the card, after the minimum time", async () => {
    const start = vi.fn(async () => ({ ticket: "t1", minSeconds: 3 }));
    const tickets = createPlayTickets(start);
    await tickets.open("daily_quest", "daily.a-b");
    const run = vi.fn(async (headers: Record<string, string>) => headers);
    const pending = tickets.claim("daily_quest", "daily.a-b", run);
    await vi.advanceTimersByTimeAsync(500);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3000);
    expect(await pending).toEqual({ "x-play-ticket": "t1" });
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("opens a card itself when it was never opened, and waits", async () => {
    const start = vi.fn(async () => ({ ticket: "t2", minSeconds: 2 }));
    const tickets = createPlayTickets(start);
    const pending = tickets.claim("activity", "act_a", async (h) => h);
    await vi.advanceTimersByTimeAsync(2500);
    expect(await pending).toEqual({ "x-play-ticket": "t2" });
  });

  it("claims without a ticket when the server has none to give", async () => {
    const tickets = createPlayTickets(async () => {
      throw new Error("404");
    });
    expect(await tickets.claim("activity", "act_a", async (h) => h)).toEqual(
      {},
    );
    const odd = createPlayTickets(async () => ({}) as never);
    expect(await odd.claim("activity", "act_a", async (h) => h)).toEqual({});
  });

  it("replaces a ticket the server says is stale, once", async () => {
    let n = 0;
    const tickets = createPlayTickets(async () => ({
      ticket: `t${++n}`,
      minSeconds: 0,
    }));
    const seen: string[] = [];
    const pending = tickets.claim("activity", "act_a", async (headers) => {
      seen.push(headers["x-play-ticket"]!);
      if (seen.length === 1)
        throw new ApiRequestError("old", "PLAY_TICKET_EXPIRED", "r");
      return "ok";
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(await pending).toBe("ok");
    expect(seen).toEqual(["t1", "t2"]);
  });

  it("does not hide other errors", async () => {
    const tickets = createPlayTickets(async () => ({
      ticket: "t",
      minSeconds: 0,
    }));
    const pending = tickets.claim("activity", "act_a", async () => {
      throw new ApiRequestError("held", "REWARDS_ON_HOLD", "r");
    });
    const caught = pending.catch((e: ApiRequestError) => e.code);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await caught).toBe("REWARDS_ON_HOLD");
  });
});
