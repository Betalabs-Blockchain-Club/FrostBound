import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  DEFAULT_AVATAR_ID,
  isAllowedAvatarId,
  type Me,
  type OptionalFeatureFlags,
} from "@frostbound/contracts";
import { ActivitiesScreen } from "../activities/ActivitiesScreen.js";
import { createActivitiesApi } from "../activities/api.js";
import { ProfileForm } from "../profile/ProfileForm.js";
import type { SessionController } from "../../session/sessionController.js";
import { AppShell, NotFoundScreen } from "./AppShell.js";
import { CottageScreen } from "../playerSpaces/CottageScreen.js";
import { DiaryScreen } from "../playerSpaces/DiaryScreen.js";
import { InventoryScreen } from "../playerSpaces/InventoryScreen.js";
import { createPlayerSpacesApi } from "../playerSpaces/api.js";
import { WishesScreen } from "../playerSpaces/WishesScreen.js";
import { VillageScreen } from "../village/VillageScreen.js";
import { LoadingState } from "../../components/ui/index.js";
import { AdminScreen } from "../admin/AdminScreen.js";
import { CommunityScreen } from "../community/CommunityScreen.js";
import { createCommunityApi } from "../community/api.js";
import { ApiRequestError } from "../../lib/api.js";
import "../admin/admin.css";
import "../community/community.css";
import {
  CottageVisitScreen,
  KitchenScreen,
  PostOfficeScreen,
  SecretSantaScreen,
} from "../optional/OptionalFeatureScreens.js";
import { createOptionalFeatureApi } from "../optional/api.js";
import "../optional/optional.css";
import "../playerSpaces/player-spaces.css";
import {
  LeaderboardScreen,
  MarketScreen,
  ObservatoryScreen,
  TreeScreen,
  WalletScreen,
} from "../integrated/FeatureScreens.js";
import "./app.css";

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
    communityApi: ReturnType<typeof createCommunityApi>;
    optionalApi: ReturnType<typeof createOptionalFeatureApi>;
    optionalFeatures: OptionalFeatureFlags;
    onNavigate: (path: string) => void;
  },
) {
  switch (path) {
    case "/":
    case "/village":
      return (
        <VillageScreen api={props.spacesApi} onNavigate={props.onNavigate} />
      );
    case "/explore":
      return (
        <Suspense fallback={<LoadingState label="Preparing the 3D village…" />}>
          <Village3DScreen
            onExit={() => props.onNavigate("/village")}
            onNavigate={props.onNavigate}
          />
        </Suspense>
      );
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
      return props.optionalFeatures.purchases ? (
        <MarketScreen
          controller={props.controller}
          sponsoredGasEnabled={props.optionalFeatures.sponsoredGas}
        />
      ) : (
        <OptionalFeatureUnavailable title="Village Market" />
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
    communityApi,
    optionalApi,
    optionalFeatures,
    onNavigate: navigate,
  });

  return (
    <AppShell
      me={props.me}
      path={path}
      onNavigate={navigate}
      onSignOut={() => void props.controller.signOut()}
      optionalRoutes={optionalRoutes}
      hiddenRoutes={["/market"]}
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
      {page ?? <NotFoundScreen onHome={() => navigate("/village")} />}
    </AppShell>
  );
}
