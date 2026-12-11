import { renderToStaticMarkup } from "react-dom/server";
import type { Me } from "@frostbound/contracts";
import { describe, expect, it, vi } from "vitest";
import { AppShell, AccessDeniedScreen, NotFoundScreen } from "./AppShell.js";
import { APP_ROUTES } from "./routes.js";

const me = {
  player: {
    id: "player_test",
    displayName: "Snowfall",
    avatarId: "avatar_01",
    eligibilityStatus: "eligible",
    accountStatus: "active",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
  onboardingComplete: true,
} satisfies Me;

describe("authenticated app shell", () => {
  it("renders accessible desktop and mobile routes without changing feature screens", () => {
    const markup = renderToStaticMarkup(
      <AppShell
        me={me}
        path="/village"
        onNavigate={vi.fn()}
        onSignOut={vi.fn()}
      >
        <p>Feature content</p>
      </AppShell>,
    );

    expect(markup).toContain('aria-label="Main navigation"');
    expect(markup).toContain('aria-label="Mobile navigation"');
    expect(markup).toContain('href="/village" aria-current="page"');
    expect(markup).toContain("Skip to content");
    expect(markup).toContain("Feature content");
    for (const route of APP_ROUTES)
      expect(markup).toContain(`href="${route.path}"`);
  });

  it("renders explicit not-found and access-denied states", () => {
    const notFound = renderToStaticMarkup(<NotFoundScreen onHome={vi.fn()} />);
    const denied = renderToStaticMarkup(
      <AccessDeniedScreen onSignOut={vi.fn()} />,
    );
    expect(notFound).toContain("This path isn&#x27;t on the map");
    expect(denied).toContain("This space is for its owner");
    expect(denied).toContain("Sign out");
  });
});
