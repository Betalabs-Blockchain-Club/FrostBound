import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  DEFAULT_AVATAR_ID,
  isAllowedAvatarId,
  type Me,
  type OptionalFeatureFlags,
} from "@frostbound/contracts";
import { createActivitiesApi } from "../activities/api.js";
import { ProfileForm } from "../profile/ProfileForm.js";
import type { SessionController } from "../../session/sessionController.js";
import { AppShell, NotFoundScreen } from "./AppShell.js";
import { APP_ROUTES } from "./routes.js";
import { createPlayerSpacesApi } from "../playerSpaces/api.js";
import { LoadingState } from "../../components/ui/index.js";
import { createCommunityApi } from "../community/api.js";
import { ApiRequestError } from "../../lib/api.js";
import "../admin/admin.css";
import "../community/community.css";
import { createOptionalFeatureApi } from "../optional/api.js";
import "../optional/optional.css";
import "../playerSpaces/player-spaces.css";
import "./app.css";

const ActivitiesScreen = lazy(() =>
  import("../activities/ActivitiesScreen.js").then((m) => ({
    default: m.ActivitiesScreen,
  })),
);
const CottageScreen = lazy(() =>
  import("../playerSpaces/CottageScreen.js").then((m) => ({
    default: m.CottageScreen,
  })),
);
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
const MarketScreen = lazy(() =>
  import("../integrated/FeatureScreens.js").then((m) => ({
    default: m.MarketScreen,
  })),
);
const ObservatoryScreen = lazy(() =>
  import("../integrated/FeatureScreens.js").then((m) => ({
    default: m.ObservatoryScreen,
  })),
);
const WalletScreen = lazy(() =>
  import("../integrated/FeatureScreens.js").then((m) => ({
    default: m.WalletScreen,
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
    activitiesApi: ReturnType<typeof createActivitiesApi>;
    communityApi: ReturnType<typeof createCommunityApi>;
    optionalApi: ReturnType<typeof createOptionalFeatureApi>;
    optionalFeatures: OptionalFeatureFlags;
    onNavigate: (path: string) => void;
  },
) {
  switch (path) {
    case "/":
    case "/village":
    case "/explore":
      return null;
    case "/activities":
      return (
        <ActivitiesScreen
          api={createActivitiesApi({
            getToken: () => props.controller.getAccessToken(),
          })}
        />
      );
    case "/inventory":
      return <InventoryScreen api={props.spacesApi} />;
    case "/cottage":
      return <CottageScreen api={props.spacesApi} />;
    case "/diary":
      return <DiaryScreen api={props.spacesApi} />;
    case "/wishes":
      return <WishesScreen api={props.spacesApi} />;
    case "/community":
      return <CommunityScreen api={props.communityApi} />;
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
        <CottageVisitScreen api={props.optionalApi} />
      ) : (
        <OptionalFeatureUnavailable title="Cottage visiting" />
      );
    case "/profile":
      return (
        <ProfileScreen
          me={props.me}
          controller={props.controller}
          onNavigate={props.onNavigate}
        />
      );
    case "/market":
      return (
        <MarketScreen
          controller={props.controller}
          sponsoredGasEnabled={false}
          purchasesEnabled={false}
        />
      );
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
    case "/wallet":
      return <WalletScreen controller={props.controller} />;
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
      purchases: false,
      distribution: false,
      chainIndexer: false,
      sponsoredGas: false,
    });
  const [featureFlagsError, setFeatureFlagsError] = useState(false);
  const [isStaff, setIsStaff] = useState(false);
  const [staffContextError, setStaffContextError] = useState(false);
  const spacesApi = useMemo(
    () =>
      createPlayerSpacesApi({
        getToken: (forceRefresh) =>
          props.controller.getAccessToken(forceRefresh),
      }),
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
      .then(() => {
        if (active) setIsStaff(true);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        if (
          cause instanceof ApiRequestError &&
          (cause.code === "STAFF_ROLE_REQUIRED" ||
            cause.code === "PLAYER_INELIGIBLE")
        ) {
          setIsStaff(false);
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
    ...(optionalFeatures.purchases
      ? [
          {
            path: "/market",
            label: "Market",
            description: "Seasonal catalogue",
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
    activitiesApi,
    communityApi,
    optionalApi,
    optionalFeatures,
    onNavigate: navigate,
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
      <Suspense fallback={<LoadingState label="Preparing the 3D village…" />}>
        <Village3DScreen
          playerName={props.me.player.displayName}
          onExit={() => navigate("/village")}
          onNavigate={navigate}
          featurePath={path}
          spacesApi={spacesApi}
          activitiesApi={activitiesApi}
          cottageVisitingEnabled={optionalFeatures.cottageVisiting}
          optionalFeatures={optionalFeatures}
          isStaff={isStaff}
          featurePanel={
            isVillagePath
              ? null
              : (featurePage ?? (
                  <NotFoundScreen onHome={() => navigate("/village")} />
                ))
          }
          onSignOut={() => void props.controller.signOut()}
          onProfile={() => navigate("/profile")}
        />
      </Suspense>
    </AppShell>
  );
}
