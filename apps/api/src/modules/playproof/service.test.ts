import { describe, expect, it } from "vitest";
import { PlayProofService } from "./service.js";

const T0 = new Date("2026-12-28T10:00:00.000Z");
const after = (seconds: number) => new Date(T0.getTime() + seconds * 1000);
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
};

describe("proof of play", () => {
  const make = () => new PlayProofService({ secret: "test-secret" });

  it("accepts a ticket once the card has been open long enough", () => {
    const proof = make();
    const { ticket, minSeconds } = proof.start("p1", "activity", "act_a", T0);
    expect(minSeconds).toBeGreaterThan(0);
    expect(
      code(() => proof.check("p1", "activity", "act_a", ticket, after(5))),
    ).toBeUndefined();
  });

  it("refuses a missing, copied-to-someone-else or reused ticket", () => {
    const proof = make();
    const { ticket } = proof.start("p1", "activity", "act_a", T0);
    expect(
      code(() => proof.check("p1", "activity", "act_a", undefined, after(5))),
    ).toBe("PLAY_TICKET_REQUIRED");
    expect(
      code(() => proof.check("p2", "activity", "act_a", ticket, after(5))),
    ).toBe("PLAY_TICKET_INVALID");
    expect(
      code(() => proof.check("p1", "activity", "act_b", ticket, after(5))),
    ).toBe("PLAY_TICKET_INVALID");
    expect(
      code(() => proof.check("p1", "daily_quest", "act_a", ticket, after(5))),
    ).toBe("PLAY_TICKET_INVALID");
    expect(
      code(() =>
        proof.check("p1", "activity", "act_a", `${ticket}x`, after(5)),
      ),
    ).toBe("PLAY_TICKET_INVALID");
    expect(
      code(() => proof.check("p1", "activity", "act_a", ticket, after(5))),
    ).toBeUndefined();
    expect(
      code(() => proof.check("p1", "activity", "act_a", ticket, after(6))),
    ).toBe("PLAY_TICKET_USED");
  });

  it("refuses a claim that comes too fast", () => {
    const proof = make();
    const { ticket } = proof.start("p1", "daily_quest", "daily.a-b", T0);
    expect(
      code(() =>
        proof.check("p1", "daily_quest", "daily.a-b", ticket, after(1)),
      ),
    ).toBe("PLAY_TOO_FAST");
  });

  it("asks for a fresh ticket, without a strike, when a card sat open for hours", () => {
    const proof = make();
    const { ticket } = proof.start("p1", "activity", "act_a", T0);
    for (let i = 0; i < 20; i++)
      expect(
        code(() =>
          proof.check("p1", "activity", "act_a", ticket, after(3 * 3600)),
        ),
      ).toBe("PLAY_TICKET_EXPIRED");
    expect(proof.isOnHold("p1")).toBe(false);
  });

  it("pauses rewards after repeated rejected claims, until an admin releases it", async () => {
    const proof = make();
    for (let i = 0; i < 5; i++)
      code(() => proof.check("p1", "activity", "act_a", undefined, after(i)));
    expect(proof.isOnHold("p1")).toBe(false);
    code(() => proof.check("p1", "activity", "act_a", undefined, after(6)));
    expect(proof.isOnHold("p1")).toBe(true);
    expect(proof.listHolds()).toMatchObject([{ playerId: "p1", strikes: 6 }]);
    expect(code(() => proof.start("p1", "activity", "act_a", after(7)))).toBe(
      "REWARDS_ON_HOLD",
    );
    expect(
      code(() => proof.check("p1", "activity", "act_a", "x.1.y", after(7))),
    ).toBe("REWARDS_ON_HOLD");
    expect(proof.isOnHold("p2")).toBe(false);
    expect(await proof.release("p1", "admin", after(8))).toBe(true);
    expect(await proof.release("p1", "admin", after(8))).toBe(false);
    expect(
      code(() => proof.start("p1", "activity", "act_a", after(9))),
    ).toBeUndefined();
  });

  it("forgets old strikes: slow, occasional mistakes never add up", () => {
    const proof = make();
    for (let i = 0; i < 12; i++)
      code(() =>
        proof.check("p1", "activity", "act_a", undefined, after(i * 3600)),
      );
    expect(proof.isOnHold("p1")).toBe(false);
  });
});
