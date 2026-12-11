export interface AppRoute {
  path: string;
  label: string;
  description: string;
}

export const APP_ROUTES: readonly AppRoute[] = [
  { path: "/village", label: "Village", description: "Explore the village" },
  {
    path: "/explore",
    label: "3D Explore",
    description: "Walk the original 3D village",
  },
  {
    path: "/activities",
    label: "Activities",
    description: "Free village activities",
  },
  {
    path: "/inventory",
    label: "Inventory",
    description: "Your owned decorations",
  },
  {
    path: "/cottage",
    label: "Cottage",
    description: "Your fixed cottage and slots",
  },
  { path: "/diary", label: "Diary", description: "Your private diary" },
  {
    path: "/wishes",
    label: "Wishing Well",
    description: "Submit and view wishes",
  },
  {
    path: "/community",
    label: "Community",
    description: "Public village wishes and support",
  },
  { path: "/market", label: "Market", description: "Seasonal catalogue" },
  { path: "/tree", label: "Common Tree", description: "Shared village tree" },
  {
    path: "/leaderboard",
    label: "Hall of Fame",
    description: "Community standings",
  },
  {
    path: "/observatory",
    label: "Observatory",
    description: "Village transactions",
  },
  { path: "/wallet", label: "Wallet", description: "Optional wallet setup" },
];
