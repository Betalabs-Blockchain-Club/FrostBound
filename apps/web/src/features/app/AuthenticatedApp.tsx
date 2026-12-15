import { CommunitySummary, LevelCard } from "../levels/LevelCards.js";
import { Announcements } from "./Announcements.js";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { music } from "../music/music.js";
import {
  DEFAULT_AVATAR_ID,
  isAllowedAvatarId,
  type AvatarId,
  type LeaderboardSnapshot,
  type Me,
  type OptionalFeatureFlags,
} from "@frostbound/contracts";
import { createActivitiesApi } from "../activities/api.js";
import { createQuestApi } from "../quests/api.js";
import { ProfileForm } from "../profile/ProfileForm.js";
import type { SessionController } from "../../session/sessionController.js";
import { AppShell, NotFoundScreen } from "./AppShell.js";
import { APP_ROUTES } from "./routes.js";
import { createPlayerSpacesApi } from "../playerSpaces/api.js";
import { LoadingState } from "../../components/ui/index.js";
import { appearanceStore } from "../avatar/store.js";
import { createCommunityApi } from "../community/api.js";
import {
  ApiRequestError,
  createAuthenticatedApiRequest,
  type AuthenticatedApiRequest,
} from "../../lib/api.js";
import { WISH_SUBMITTED_EVENT } from "../village3d/environments.js";
import "../admin/admin.css";
import "../community/community.css";
import { createOptionalFeatureApi } from "../optional/api.js";
import "../optional/optional.css";
import "../playerSpaces/player-spaces.css";
import "./app.css";

const DiaryScreen = lazy(() =>
  import("../playerSpaces/DiaryScreen.js").then((m) => ({
    default: m.DiaryScreen,
  })),
);
const InventoryScreen = lazy(() =>
  import("../playerSpaces/InventoryScreen.js").then((m) => ({
    default: m.InventoryScreen,
  })),
);
const WishesScreen = lazy(() =>
  import("../playerSpaces/WishesScreen.js").then((m) => ({
    default: m.WishesScreen,
  })),
);
const ChainScreen = lazy(() =>
  import("../chain/ChainScreen.js").then((m) => ({ default: m.ChainScreen })),
);
const AdminScreen = lazy(() =>
  import("../admin/AdminScreen.js").then((m) => ({ default: m.AdminScreen })),
);
const CommunityScreen = lazy(() =>
  import("../community/CommunityScreen.js").then((m) => ({
    default: m.CommunityScreen,
  })),
);
const PostOfficeScreen = lazy(() =>
  import("../optional/OptionalFeatureScreens.js").then((m) => ({
    default: m.PostOfficeScreen,
  })),
);
const SecretSantaScreen = lazy(() =>
  import("../optional/OptionalFeatureScreens.js").then((m) => ({
    default: m.SecretSantaScreen,
  })),
);
const KitchenScreen = lazy(() =>
  import("../optional/OptionalFeatureScreens.js").then((m) => ({
    default: m.KitchenScreen,
  })),
);
const CottageVisitScreen = lazy(() =>
  import("../optional/OptionalFeatureScreens.js").then((m) => ({
    default: m.CottageVisitScreen,
  })),
);
const TreeScreen = lazy(() =>
  import("../integrated/FeatureScreens.js").then((m) => ({
    default: m.TreeScreen,
  })),
);
const LeaderboardScreen = lazy(() =>
  import("../integrated/FeatureScreens.js").then((m) => ({
    default: m.LeaderboardScreen,
  })),
);
const ObservatoryScreen = lazy(() =>
  import("../integrated/FeatureScreens.js").then((m) => ({
    default: m.ObservatoryScreen,
  })),
);

const PurchaseHistoryScreen = lazy(() =>
  import("../purchases/PurchaseHistoryScreen.js").then((m) => ({
    default: m.PurchaseHistoryScreen,
  })),
);

const Village3DScreen = lazy(() =>
  import("../village3d/Village3DScreen.js").then((module) => ({
    default: module.Village3DScreen,
  })),
);

function currentPath(): string {
  return window.location.pathname.replace(/\/$/, "") || "/";
}

function OptionalFeatureUnavailable({ title }: { title: string }) {
  return (
    <section className="fb-page fb-placeholder" role="status">
      <p className="fb-eyebrow">Optional event feature</p>
      <h1 className="fb-page-title">{title}</h1>
      <p className="fb-page-description">
        This feature is not enabled for the current event.
      </p>
    </section>
  );
}

function ProfileScreen(props: {
  me: Me;
  controller: SessionController;
  onNavigate: (path: string) => void;
  avatar: AvatarId;
  onAvatarChange: (avatarId: AvatarId) => void;
}) {
  const { player } = props.me;
  return (
    <section className="fb-page">
      <p className="fb-eyebrow">Player profile</p>
      <h1 className="fb-page-title">Your profile</h1>
      <ProfileForm
        initialName={player.displayName}
        initialAvatar={
          isAllowedAvatarId(player.avatarId)
            ? player.avatarId
            : DEFAULT_AVATAR_ID
        }
        avatar={props.avatar}
        onAvatarChange={props.onAvatarChange}
        submitLabel="Save profile"
        onCancel={() => props.onNavigate("/village")}
        onSubmit={async (displayName, avatarId) => {
          const result = await props.controller.updateProfile({
            displayName,
            avatarId,
          });
          return result;
        }}
      />
    </section>
  );
}

function resolvePage(
  path: string,
  props: {
    me: Me;
    controller: SessionController;
    spacesApi: ReturnType<typeof createPlayerSpacesApi>;
    request: AuthenticatedApiRequest;
    activitiesApi: ReturnType<typeof createActivitiesApi>;
    communityApi: ReturnType<typeof createCommunityApi>;
    optionalApi: ReturnType<typeof createOptionalFeatureApi>;
    optionalFeatures: OptionalFeatureFlags;
    onNavigate: (path: string) => void;
    avatar: AvatarId;
    onAvatarChange: (avatarId: AvatarId) => void;
  },
) {
  switch (path) {
    case "/":
    case "/village":
    case "/explore":
      return null;
    case "/activities":
    case "/reindeer-stable":
      // The rink and stable have no other panel: their quests are on screen.
      return <p>Today's quests are waiting in the panel beside you.</p>;
    case "/inventory":
      return <InventoryScreen api={props.spacesApi} />;
    case "/cottage":
      // The cottage is walked into and decorated in the 3D view itself.
      return null;
    case "/diary":
      return <DiaryScreen api={props.spacesApi} />;
    case "/wishes":
      return <WishesScreen api={props.spacesApi} />;
    case "/community":
      return (
        <>
          <CommunitySummary api={props.spacesApi} />
          <CommunityScreen api={props.communityApi} />
        </>
      );
    case "/admin":
    case "/admin/moderation":
      return (
        <AdminScreen
          api={props.communityApi}
          optionalApi={props.optionalApi}
          optionalFeatures={props.optionalFeatures}
          path={path}
        />
      );
    case "/admin/chain":
      return <ChainScreen request={props.request} />;
    case "/post-office":
      return props.optionalFeatures.postOffice ? (
        <PostOfficeScreen
          api={props.optionalApi}
          playerId={props.me.player.id}
        />
      ) : (
        <OptionalFeatureUnavailable title="Village Post Office" />
      );
    case "/secret-santa":
      return props.optionalFeatures.secretSanta ? (
        <SecretSantaScreen api={props.optionalApi} />
      ) : (
        <OptionalFeatureUnavailable title="Secret Santa" />
      );
    case "/kitchen":
      return props.optionalFeatures.kitchen ? (
        <KitchenScreen api={props.optionalApi} />
      ) : (
        <OptionalFeatureUnavailable title="Community Kitchen" />
      );
    case "/visit-cottage":
      return props.optionalFeatures.cottageVisiting ? (
        <CottageVisitScreen
          api={props.optionalApi}
          onVisit={() => props.onNavigate("/cottage")}
        />
      ) : (
        <OptionalFeatureUnavailable title="Cottage visiting" />
      );
    case "/profile":
      return (
        <>
          <LevelCard api={props.spacesApi} />
          <ProfileScreen
            me={props.me}
            controller={props.controller}
            onNavigate={props.onNavigate}
            avatar={props.avatar}
            onAvatarChange={props.onAvatarChange}
          />
        </>
      );
    case "/market":
    case "/shops/candy-shop":
    case "/shops/ornament-shop":
    case "/shops/lights-shop":
    case "/shops/market-stall":
    case "/shops/tree-lot":
      return <p>Visit this shop in the 3D village to browse its shelves.</p>;
    case "/tree":
      return <TreeScreen controller={props.controller} />;
    case "/leaderboard":
      return <LeaderboardScreen controller={props.controller} />;
    case "/observatory":
      return (
        <ObservatoryScreen
          controller={props.controller}
          chainIndexerEnabled={props.optionalFeatures.chainIndexer}
        />
      );
    case "/purchases":
      return <PurchaseHistoryScreen request={props.request} />;
    default:
      return null;
  }
}

export function AuthenticatedApp(props: {
  me: Me;
  controller: SessionController;
}) {
  const [path, setPath] = useState(currentPath);
  const [optionalFeatures, setOptionalFeatures] =
    useState<OptionalFeatureFlags>({
      postOffice: false,
      secretSanta: false,
      kitchen: false,
      cottageVisiting: false,
      chainIndexer: false,
    });
  const [featureFlagsError, setFeatureFlagsError] = useState(false);
  const [isStaff, setIsStaff] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [staffContextError, setStaffContextError] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState<AvatarId | null>(null);
  const savedAvatar = isAllowedAvatarId(props.me.player.avatarId)
    ? props.me.player.avatarId
    : DEFAULT_AVATAR_ID;
  const spacesApi = useMemo(() => {
    const api = createPlayerSpacesApi({
      getToken: (forceRefresh) => props.controller.getAccessToken(forceRefresh),
    });
    return {
      ...api,
      submitWish: async (...args: Parameters<typeof api.submitWish>) => {
        const wish = await api.submitWish(...args);
        window.dispatchEvent(new Event(WISH_SUBMITTED_EVENT));
        return wish;
      },
    };
  }, [props.controller]);
  // The saved look is shared by every 3D view, so it is read once on entry.
  useEffect(() => {
    spacesApi.getAvatar().then(
      (look) => appearanceStore.set({ look }),
      () => {},
    );
  }, [spacesApi]);
  const request = useMemo(
    () =>
      createAuthenticatedApiRequest({
        getToken: (forceRefresh) =>
          props.controller.getAccessToken(forceRefresh),
      }),
    [props.controller],
  );
  const worldApi = useMemo(() => {
    const request = createAuthenticatedApiRequest({
      getToken: (forceRefresh) => props.controller.getAccessToken(forceRefresh),
    });
    return {
      getLeaderboard: () =>
        request<LeaderboardSnapshot>("/v1/leaderboards?limit=25"),
    };
  }, [props.controller]);
  const questApi = useMemo(
    () => createQuestApi({ getToken: () => props.controller.getAccessToken() }),
    [props.controller],
  );
  const activitiesApi = useMemo(
    () =>
      createActivitiesApi({
        getToken: () => props.controller.getAccessToken(),
      }),
    [props.controller],
  );
  const communityApi = useMemo(
    () =>
      createCommunityApi({
        getToken: (forceRefresh) =>
          props.controller.getAccessToken(forceRefresh),
      }),
    [props.controller],
  );
  const optionalApi = useMemo(
    () =>
      createOptionalFeatureApi({
        getToken: (forceRefresh) =>
          props.controller.getAccessToken(forceRefresh),
      }),
    [props.controller],
  );

  // Background music belongs to the signed-in village, across every screen.
  useEffect(() => {
    music.enter();
    return () => music.leave();
  }, []);

  useEffect(() => {
    if (path !== "/profile") setAvatarPreview(null);
  }, [path]);

  useEffect(() => {
    setAvatarPreview(null);
  }, [savedAvatar]);

  useEffect(() => {
    const updatePath = () => setPath(currentPath());
    window.addEventListener("popstate", updatePath);
    return () => window.removeEventListener("popstate", updatePath);
  }, []);

  function navigate(nextPath: string) {
    window.history.pushState(null, "", nextPath);
    setPath(currentPath());
    document.getElementById("fb-main")?.focus();
  }

  useEffect(() => {
    let active = true;
    void optionalApi
      .getFlags()
      .then((flags) => {
        if (active) setOptionalFeatures(flags);
      })
      .catch(() => {
        if (active) setFeatureFlagsError(true);
      });
    return () => {
      active = false;
    };
  }, [optionalApi]);

  useEffect(() => {
    let active = true;
    void communityApi
      .getAdminContext()
      .then((context) => {
        if (active) {
          setIsStaff(true);
          setIsAdmin(Boolean(context?.roles?.includes("admin")));
        }
      })
      .catch((cause: unknown) => {
        if (!active) return;
        if (
          cause instanceof ApiRequestError &&
          (cause.code === "STAFF_ROLE_REQUIRED" ||
            cause.code === "PLAYER_INELIGIBLE")
        ) {
          setIsStaff(false);
          setIsAdmin(false);
          return;
        }
        setStaffContextError(true);
      });
    return () => {
      active = false;
    };
  }, [communityApi]);

  const optionalRoutes = [
    ...(isStaff
      ? [
          {
            path: "/admin",
            label: "Moderation",
            description: "Staff community tools",
          },
        ]
      : []),
    ...(isAdmin
      ? [
          {
            path: "/admin/chain",
            label: "Chain",
            description: "Deploy and publish receipts",
          },
        ]
      : []),
    ...(optionalFeatures.postOffice
      ? [
          {
            path: "/post-office",
            label: "Post Office",
            description: "Private village notes",
          },
        ]
      : []),
    ...(optionalFeatures.secretSanta
      ? [
          {
            path: "/secret-santa",
            label: "Secret Santa",
            description: "Opt-in private matching",
          },
        ]
      : []),
    ...(optionalFeatures.kitchen
      ? [
          {
            path: "/kitchen",
            label: "Kitchen",
            description: "Shared free-resource cooking",
          },
        ]
      : []),
    ...(optionalFeatures.cottageVisiting
      ? [
          {
            path: "/visit-cottage",
            label: "Visit Cottage",
            description: "Visit a public cottage",
          },
        ]
      : []),
  ];

  const page = resolvePage(path, {
    me: props.me,
    controller: props.controller,
    spacesApi,
    request,
    activitiesApi,
    communityApi,
    optionalApi,
    optionalFeatures,
    onNavigate: navigate,
    avatar: avatarPreview ?? savedAvatar,
    onAvatarChange: setAvatarPreview,
  });

  const isVillagePath =
    path === "/" || path === "/village" || path === "/explore";
  const featurePage = page;

  return (
    <AppShell
      me={props.me}
      path={path}
      onNavigate={navigate}
      onSignOut={() => void props.controller.signOut()}
      optionalRoutes={optionalRoutes}
      hiddenRoutes={APP_ROUTES.map((route) => route.path)}
      immersive
    >
      {isVillagePath && <Announcements load={communityApi.getAnnouncements} />}
      <Suspense fallback={<LoadingState label="Preparing the 3D village…" />}>
        <Village3DScreen
          playerId={props.me.player.id}
          playerName={props.me.player.displayName}
          avatarId={avatarPreview ?? savedAvatar}
          worldApi={worldApi}
          notices={
            featureFlagsError || staffContextError ? (
              <>
                {featureFlagsError && (
                  <p className="fb-inline-error" role="status">
                    Optional features could not be checked and remain hidden.
                  </p>
                )}
                {staffContextError && (
                  <p className="fb-inline-error" role="status">
                    Staff navigation could not be verified and remains hidden.
                  </p>
                )}
              </>
            ) : null
          }
          onExit={() => navigate("/village")}
          onNavigate={navigate}
          featurePath={path}
          spacesApi={spacesApi}
          activitiesApi={activitiesApi}
          questApi={questApi}
          cottageVisitingEnabled={optionalFeatures.cottageVisiting}
          optionalFeatures={optionalFeatures}
          isStaff={isStaff}
          isAdmin={isAdmin}
          featurePanel={
            isVillagePath
              ? null
              : (featurePage ?? (
                  <NotFoundScreen onHome={() => navigate("/village")} />
                ))
          }
          onSignOut={() => void props.controller.signOut()}
        />
      </Suspense>
    </AppShell>
  );
}
