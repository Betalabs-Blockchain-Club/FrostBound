import { renderToStaticMarkup } from "react-dom/server";
import type { SantaMessage, SantaState } from "@frostbound/contracts";
import { describe, expect, it, vi } from "vitest";
import { createOptionalFeatureApi } from "../optional/api.js";
import {
  SantaConversationView,
  SantaMessageCard,
  SantaWaitingCard,
  SUGGESTED_GREETINGS,
  mergeMessages,
  messageLength,
  type ConversationProps,
} from "./SecretSantaScreen.js";

const partner = { displayName: "Ivy Frost", avatarId: "avatar_02" as const };
const message = (
  id: string,
  at: string,
  extra: Partial<SantaMessage> = {},
): SantaMessage => ({
  id,
  mine: false,
  sender: partner,
  content: `text ${id}`,
  createdAt: at,
  removed: false,
  ...extra,
});

const view = (extra: Partial<ConversationProps> = {}) =>
  renderToStaticMarkup(
    <SantaConversationView
      partner={partner}
      messages={[]}
      loading={false}
      loadError={null}
      draft=""
      sending={false}
      sendError={null}
      showCard={false}
      reporting={null}
      reportNotice={null}
      onDraft={vi.fn()}
      onSend={vi.fn()}
      onRetry={vi.fn()}
      onCloseCard={vi.fn()}
      onReport={vi.fn()}
      onSubmitReport={vi.fn()}
      {...extra}
    />,
  );

const waiting = (status: SantaState["status"], busy = false) =>
  renderToStaticMarkup(
    <SantaWaitingCard
      santa={{
        status,
        registrationOpen: status === "open",
        partner: null,
        pairedAt: null,
      }}
      busy={busy}
      error={null}
      onJoin={vi.fn()}
      onLeave={vi.fn()}
    />,
  );

describe("before pairing", () => {
  it("invites players to join only while registration is open", () => {
    expect(waiting("open")).toContain("Join Secret Santa");
    expect(waiting("closed")).not.toContain("Join Secret Santa");
    expect(waiting("closed")).toContain("closed for now");
  });

  it("tells a registered player the elves will pair them, and lets them leave", () => {
    const html = waiting("registered");
    expect(html).toContain("on Santa&#x27;s list");
    expect(html).toContain("Take my name off the list");
  });

  it("explains the odd one out while waiting for another participant", () => {
    const html = waiting("waiting");
    expect(html).toContain("Waiting for a partner");
    expect(html).toContain("another villager joins");
  });

  it("shows a working state while an action runs", () => {
    expect(waiting("open", true)).toContain("disabled");
    expect(waiting("open", true)).toContain("Adding your name");
  });
});

describe("the paired conversation", () => {
  it("introduces the partner by name and avatar", () => {
    const html = view();
    expect(html).toContain("Ivy Frost");
    expect(html).toContain("Your Secret Santa partner");
    expect(html).toContain("⛄");
    expect(html).toContain("Ivy Frost&#x27;s avatar");
  });

  it("offers warm starter greetings and an empty state", () => {
    const html = view();
    expect(SUGGESTED_GREETINGS.length).toBeGreaterThanOrEqual(3);
    for (const greeting of SUGGESTED_GREETINGS)
      expect(html).toContain(greeting.split("'")[0]!);
    expect(html).toContain("No messages yet");
  });

  it("shows loading and error states for the thread", () => {
    expect(view({ loading: true })).toContain("Fetching your messages");
    const failed = view({ loadError: "Could not load" });
    expect(failed).toContain("Could not load");
    expect(failed).toContain("Try again");
  });

  it("lists messages in order with sender, avatar and time, received ones marked", () => {
    const html = view({
      messages: [
        message("a", "2026-12-20T09:00:00.000Z"),
        message("b", "2026-12-20T09:05:00.000Z", {
          mine: true,
          sender: { displayName: "Me", avatarId: "avatar_01" },
        }),
      ],
    });
    expect(html.indexOf("text a")).toBeLessThan(html.indexOf("text b"));
    expect(html).toContain("fb-ss-msg--received");
    expect(html).toContain("fb-ss-msg--mine");
    expect(html).toContain('dateTime="2026-12-20T09:00:00.000Z"');
    expect(html).toContain(">You<");
    expect(html).toContain("Report");
  });

  it("shows message text as text, never as markup", () => {
    const html = renderToStaticMarkup(
      <SantaMessageCard
        message={message("x", "2026-12-20T09:00:00.000Z", {
          content: '<img src=x onerror="steal()"><b>hi</b>',
        })}
      />,
    );
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;img");
  });

  it("replaces a removed message with a notice and no report button", () => {
    const html = renderToStaticMarkup(
      <SantaMessageCard
        message={message("r", "2026-12-20T09:00:00.000Z", {
          removed: true,
          content: "",
        })}
        onReport={vi.fn()}
      />,
    );
    expect(html).toContain("A moderator removed this message");
    expect(html).not.toContain(">Report<");
  });

  it("shows the Christmas card after a first message, and only then", () => {
    expect(view({ showCard: true })).toContain("Christmas card is on its way");
    expect(view()).not.toContain("Christmas card is on its way");
  });

  it("disables sending when empty, over the limit or sending, and counts characters", () => {
    const disabledSend = (html: string) =>
      /<button type="submit" disabled=""/.test(html);
    expect(disabledSend(view({ draft: "" }))).toBe(true);
    expect(disabledSend(view({ draft: "Merry Christmas" }))).toBe(false);
    expect(disabledSend(view({ draft: "x".repeat(501) }))).toBe(true);
    expect(view({ draft: "x".repeat(501) })).toContain("501 / 500");
    expect(disabledSend(view({ draft: "hi", sending: true }))).toBe(true);
    expect(view({ draft: "hi", sending: true })).toContain("Sending…");
  });

  it("shows a send error", () => {
    expect(view({ sendError: "Wait a moment" })).toContain("Wait a moment");
  });

  it("shows the report form for the chosen message", () => {
    const html = view({
      messages: [message("a", "2026-12-20T09:00:00.000Z")],
      reporting: "a",
    });
    expect(html).toContain("What&#x27;s wrong with this message?");
    expect(html).toContain("Send report");
  });
});

describe("helpers", () => {
  it("merges without duplicates, oldest first", () => {
    const a = message("a", "2026-12-20T09:00:00.000Z");
    const b = message("b", "2026-12-20T09:05:00.000Z");
    expect(mergeMessages([b], [a, b]).map((m) => m.id)).toEqual(["a", "b"]);
    expect(mergeMessages([a, b], [])).toEqual([a, b]);
  });

  it("counts characters, not code units", () => {
    expect(messageLength("🎄🎄")).toBe(2);
  });
});

describe("the Secret Santa API client", () => {
  it("calls the player and admin endpoints with the right methods and bodies", async () => {
    const calls: [string, string, unknown][] = [];
    const fetcher = vi.fn(async (url: URL, init?: RequestInit) => {
      calls.push([
        init?.method ?? "GET",
        url.pathname + url.search,
        init?.body ? JSON.parse(String(init.body)) : undefined,
      ]);
      return new Response(JSON.stringify({ data: {}, requestId: "r" }), {
        status: 200,
      });
    });
    const api = createOptionalFeatureApi({
      getToken: async () => "t",
      fetcher: fetcher as never,
      baseUrl: "http://api.test",
    });
    await api.getSanta();
    await api.joinSanta();
    await api.leaveSanta();
    await api.getSantaMessages("12");
    await api.sendSantaMessage("hello");
    await api.reportSantaMessage("m 1", "spam", "");
    await api.getSantaOverview();
    await api.setSantaRegistration(false, "closing");
    await api.runSantaPairing("go");
    await api.getSantaReports();
    await api.moderateSantaReport("r1", "dismiss", "fine");
    expect(calls).toEqual([
      ["GET", "/v1/secret-santa/me", undefined],
      ["POST", "/v1/secret-santa/join", {}],
      ["POST", "/v1/secret-santa/leave", {}],
      ["GET", "/v1/secret-santa/messages?after=12", undefined],
      ["POST", "/v1/secret-santa/messages", { content: "hello" }],
      [
        "POST",
        "/v1/secret-santa/messages/m%201/report",
        { reason: "spam", details: "" },
      ],
      ["GET", "/v1/admin/secret-santa/overview", undefined],
      [
        "POST",
        "/v1/admin/secret-santa/registration",
        { open: false, reason: "closing" },
      ],
      ["POST", "/v1/admin/secret-santa/pair", { reason: "go" }],
      ["GET", "/v1/admin/secret-santa/reports", undefined],
      [
        "POST",
        "/v1/admin/secret-santa/reports/r1",
        { action: "dismiss", reason: "fine" },
      ],
    ]);
  });
});
