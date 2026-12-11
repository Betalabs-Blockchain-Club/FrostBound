import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AdminPanel } from "./AdminScreen.js";

describe("admin shell", () => {
  it("renders the moderator navigation, privacy-scoped queue, and audit evidence", () => {
    const markup = renderToStaticMarkup(
      <AdminPanel
        path="/admin/moderation"
        roles={["moderator"]}
        reports={[
          {
            report: {
              id: "report_1",
              targetType: "wish",
              targetId: "wish_1",
              reporterPlayerId: "player_reporter",
              reason: "spam",
              details: "Please review this public wish.",
              status: "open",
              createdAt: "2026-12-11T00:00:00.000Z",
            },
            content: {
              id: "wish_1",
              content: "A public message.",
              visibility: "public",
              author: "player_author",
              createdAt: "2026-12-11T00:00:00.000Z",
            },
            hidden: false,
          },
        ]}
        messageReports={[]}
        audit={[
          {
            id: "audit_1",
            actorId: "player_moderator",
            action: "moderation_hide",
            target: "wish:wish_1",
            reason: "Reviewed",
            timestamp: "2026-12-11T00:00:00.000Z",
          },
        ]}
        secretSantaEnabled={false}
        actionError={null}
        onModerate={vi.fn()}
        onModerateMessage={vi.fn()}
        onDrawSecretSanta={vi.fn()}
      />,
    );

    expect(markup).toContain('aria-label="Admin navigation"');
    expect(markup).toContain('href="/admin/moderation" aria-current="page"');
    expect(markup).toContain("A public message.");
    expect(markup).toContain("moderation_hide");
    expect(markup).toContain("Hide content");
    expect(markup).not.toContain("private diary");
  });
});
