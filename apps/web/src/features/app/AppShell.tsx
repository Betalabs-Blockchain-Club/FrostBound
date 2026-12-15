import type { ReactNode } from "react";
import type { Me } from "@frostbound/contracts";
import { avatarLook } from "../profile/avatars.js";
import { APP_ROUTES, type AppRoute } from "./routes.js";
import { useDismissibleMenus } from "./useDismissibleMenus.js";

export function AppShell(props: {
  me: Me;
  path: string;
  onNavigate: (path: string) => void;
  onSignOut: () => void;
  optionalRoutes?: readonly AppRoute[];
  hiddenRoutes?: readonly string[];
  immersive?: boolean;
  children: ReactNode;
}) {
  useDismissibleMenus();
  const player = props.me.player;
  const avatar = avatarLook(player.avatarId);
  const selectedPath = props.path === "/" ? "/village" : props.path;
  const hiddenRoutes = new Set(props.hiddenRoutes ?? []);
  const routes = [
    ...APP_ROUTES.filter((route) => !hiddenRoutes.has(route.path)),
    ...(props.optionalRoutes ?? []),
  ];

  function navigate(event: React.MouseEvent<HTMLAnchorElement>, path: string) {
    event.preventDefault();
    props.onNavigate(path);
  }

  return (
    <div
      className={`fb-app-shell${props.immersive ? " fb-app-shell--immersive" : ""}`}
    >
      <a className="fb-skip-link" href="#fb-main">
        Skip to content
      </a>
      {!props.immersive && (
        <header className="fb-app-header">
          <button
            type="button"
            className="fb-brand"
            onClick={() => props.onNavigate("/village")}
            aria-label="FROSTBOUND home"
          >
            <span aria-hidden="true">❄</span>
            <span>FROSTBOUND</span>
          </button>
          <nav className="fb-desktop-nav" aria-label="Main navigation">
            {routes.map((route) => (
              <a
                key={route.path}
                href={route.path}
                aria-current={selectedPath === route.path ? "page" : undefined}
                onClick={(event) => navigate(event, route.path)}
              >
                {route.label}
              </a>
            ))}
          </nav>
          <details className="fb-player-menu" data-menu>
            <summary aria-label={`Player menu for ${player.displayName}`}>
              <span
                className="fb-player-avatar"
                role="img"
                aria-label={avatar.label}
              >
                {avatar.symbol}
              </span>
              <span className="fb-player-name">{player.displayName}</span>
            </summary>
            <div className="fb-player-menu__panel">
              <button
                type="button"
                onClick={() => props.onNavigate("/profile")}
              >
                Edit profile
              </button>
              <button type="button" onClick={props.onSignOut}>
                Sign out
              </button>
            </div>
          </details>
        </header>
      )}
      {!props.immersive && (
        <nav className="fb-mobile-nav" aria-label="Mobile navigation">
          {routes.slice(0, 5).map((route) => (
            <a
              key={route.path}
              href={route.path}
              aria-current={selectedPath === route.path ? "page" : undefined}
              onClick={(event) => navigate(event, route.path)}
            >
              {route.label}
            </a>
          ))}
          <details className="fb-mobile-more" data-menu>
            <summary>More</summary>
            <div className="fb-mobile-more__panel">
              {routes.slice(5).map((route) => (
                <a
                  key={route.path}
                  href={route.path}
                  aria-current={
                    selectedPath === route.path ? "page" : undefined
                  }
                  onClick={(event) => navigate(event, route.path)}
                >
                  {route.label}
                </a>
              ))}
            </div>
          </details>
        </nav>
      )}
      <main id="fb-main" className="fb-app-main" tabIndex={-1}>
        {props.children}
      </main>
      {!props.immersive && (
        <footer className="fb-app-footer">
          A fixed winter village · Your cottage, your predefined slots
        </footer>
      )}
    </div>
  );
}

export function NotFoundScreen({ onHome }: { onHome: () => void }) {
  return (
    <section className="fb-page fb-state">
      <p className="fb-eyebrow">404 · Snow-covered path</p>
      <h1 className="fb-page-title">This path isn't on the map</h1>
      <p className="fb-state__message">
        That destination does not exist. Return to the village to find your way.
      </p>
      <button type="button" onClick={onHome}>
        Return to the village
      </button>
    </section>
  );
}

export function AccessDeniedScreen({
  onSignOut,
  title = "This space is for its owner",
  message = "Your account is not permitted to access this private FROSTBOUND space.",
}: {
  onSignOut?: () => void;
  title?: string;
  message?: string;
}) {
  return (
    <section className="fb-page fb-state" role="alert">
      <p className="fb-eyebrow">Access denied</p>
      <h1 className="fb-page-title">{title}</h1>
      <p className="fb-state__message">{message}</p>
      {onSignOut && (
        <button type="button" onClick={onSignOut}>
          Sign out
        </button>
      )}
    </section>
  );
}
