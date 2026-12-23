/** The admin workspace's sections, in navigation order. */
export type AdminSectionId =
  | "overview"
  | "village"
  | "gameplay"
  | "events"
  | "shops"
  | "moderation"
  | "chain";

export interface AdminSection {
  id: AdminSectionId;
  path: string;
  label: string;
  /** Shown beside the label; drawn by CSS so it is not part of the name. */
  icon: string;
  description: string;
  /** Needs the administrator role; moderators do not see it. */
  adminOnly: boolean;
}

export const ADMIN_SECTIONS: readonly AdminSection[] = [
  {
    id: "overview",
    path: "/admin",
    label: "Overview",
    icon: "📊",
    description: "How the village and its community are doing right now.",
    adminOnly: false,
  },
  {
    id: "village",
    path: "/admin/village",
    label: "Village",
    icon: "🏘️",
    description: "Village progression, stage previews and the stage override.",
    adminOnly: true,
  },
  {
    id: "gameplay",
    path: "/admin/gameplay",
    label: "Gameplay",
    icon: "🎯",
    description: "Daily quests, quest rotation, and the storyline missions.",
    adminOnly: true,
  },
  {
    id: "events",
    path: "/admin/events",
    label: "Events",
    icon: "🎉",
    description: "Announcements and the Secret Santa draw.",
    adminOnly: true,
  },
  {
    id: "shops",
    path: "/admin/shops",
    label: "Shops",
    icon: "🛍️",
    description: "Shop categories, prices and availability.",
    adminOnly: true,
  },
  {
    id: "moderation",
    path: "/admin/moderation",
    label: "Moderation",
    icon: "🛡️",
    description: "Reports on public content, and the history of changes.",
    adminOnly: false,
  },
  {
    id: "chain",
    path: "/admin/chain",
    label: "Chain",
    icon: "⛓️",
    description: "Blockchain administration for purchase receipts.",
    adminOnly: true,
  },
];

/** The section a path belongs to; the overview for anything unknown. */
export function sectionForPath(path: string): AdminSection {
  return (
    ADMIN_SECTIONS.find((section) => section.path === path) ??
    ADMIN_SECTIONS[0]!
  );
}

export function sectionsFor(roles: readonly string[]): AdminSection[] {
  const admin = roles.includes("admin");
  return ADMIN_SECTIONS.filter((section) => admin || !section.adminOnly);
}
