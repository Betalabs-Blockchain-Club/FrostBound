import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CommunityPanel } from "./CommunityScreen.js";

describe("community feed UI", () => {
  it("renders explicit public content, support state, and accessible reporting controls", () => {
    const markup = renderToStaticMarkup(
      <CommunityPanel
        items={[
          {
            id: "wish_public",
            content: "A peaceful winter",
            visibility: "public",
            author: "player_123",
            createdAt: "2026-12-11T00:00:00.000Z",
            supportCount: 2,
            supportedByMe: true,
          },
          {
            id: "wish_anonymous",
            content: "Snow for all",
            visibility: "anonymous_public",
            createdAt: "2026-12-11T00:00:00.000Z",
            supportCount: 0,
            supportedByMe: false,
          },
        ]}
        reportingId={null}
        notice={null}
        error={null}
        onSupport={vi.fn()}
        onReport={vi.fn()}
      />,
    );

    expect(markup).toContain("Community wishes");
    expect(markup).toContain("Send support (0)");
    expect(markup).toContain("Supported (2)");
    expect(markup).toContain("A neighbor, anonymously");
    expect(markup).not.toContain("player_123");
    expect(markup).toContain('aria-label="Report details"');
    expect(markup).toContain('aria-pressed="true"');
  });
});
