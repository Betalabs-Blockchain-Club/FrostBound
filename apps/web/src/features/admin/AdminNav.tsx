import {
  sectionForPath,
  sectionsFor,
  type AdminSectionId,
} from "./sections.js";

/** Goes to another admin page without reloading the app. */
export function go(event: React.MouseEvent<HTMLAnchorElement>, path: string) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0)
    return;
  event.preventDefault();
  history.pushState({}, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
}

/** Switches page in place, keeping the address bar in step. */
export function select(
  event: React.MouseEvent<HTMLAnchorElement>,
  path: string,
  onSelect: (path: string) => void,
) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0)
    return;
  event.preventDefault();
  history.replaceState({}, "", path);
  onSelect(path);
}

/** The workspace's navigation: a sidebar on wide screens, a row on phones. */
export function AdminNav(props: {
  path: string;
  roles: readonly string[];
  badges?: Partial<Record<AdminSectionId, number>>;
  /**
   * Switches pages inside the open workspace. Without it (or for Chain, a
   * different room) the link is a real navigation.
   */
  onSelect?: ((path: string) => void) | undefined;
}) {
  const current = sectionForPath(props.path).id;
  return (
    <nav className="fb-admin-nav" aria-label="Admin navigation">
      {sectionsFor(props.roles).map((section) => {
        const count = props.badges?.[section.id];
        return (
          <a
            key={section.id}
            href={section.path}
            aria-current={section.id === current ? "page" : undefined}
            data-icon={section.icon}
            onClick={(event) =>
              props.onSelect && section.id !== "chain"
                ? select(event, section.path, props.onSelect)
                : go(event, section.path)
            }
          >
            {section.label}
            {count ? (
              <span className="fb-admin-count" aria-label={`${count} waiting`}>
                {count}
              </span>
            ) : null}
          </a>
        );
      })}
    </nav>
  );
}
