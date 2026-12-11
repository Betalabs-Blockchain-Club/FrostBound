import {
  lazy,
  Suspense,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { DEFAULT_AVATAR_ID } from "@frostbound/contracts";
import {
  ConfirmEmailScreen,
  LinkSentScreen,
  SignInScreen,
} from "./features/auth/SignInScreens.js";
import { ProfileForm } from "./features/profile/ProfileForm.js";
import type {
  SessionController,
  SessionState,
} from "./session/sessionController.js";
import { AuthenticatedApp } from "./features/app/AuthenticatedApp.js";
import { AccessDeniedScreen } from "./features/app/AppShell.js";
import { LoadingState } from "./components/ui/index.js";

const LazyEmbeddedWalletProvider = lazy(() =>
  import("./features/wallet/EmbeddedWalletProvider.js").then((module) => ({
    default: module.EmbeddedWalletProvider,
  })),
);

function MessageScreen(props: {
  title: string;
  children: React.ReactNode;
  onSignOut?: () => void;
}) {
  return (
    <>
      <h2>{props.title}</h2>
      <p>{props.children}</p>
      {props.onSignOut && (
        <button type="button" className="secondary" onClick={props.onSignOut}>
          Sign out
        </button>
      )}
    </>
  );
}

function SessionContent(props: {
  controller: SessionController;
  state: Exclude<SessionState, { status: "ready" }>;
}) {
  const { controller, state } = props;
  const signOut = () => void controller.signOut();

  switch (state.status) {
    case "loading":
      return <LoadingState label="Warming up the village…" />;
    case "signedOut":
      return (
        <SignInScreen
          notice={state.notice}
          onSendLink={controller.sendSignInLink}
        />
      );
    case "linkSent":
      return (
        <LinkSentScreen
          email={state.email}
          onBack={controller.useDifferentEmail}
        />
      );
    case "confirmEmail":
      return (
        <ConfirmEmailScreen
          error={state.error}
          onConfirm={controller.confirmEmail}
        />
      );
    case "onboarding":
      return (
        <>
          <h2>Create your player</h2>
          <p>Pick a name and avatar. You can change them later.</p>
          <ProfileForm
            initialName=""
            initialAvatar={DEFAULT_AVATAR_ID}
            submitLabel="Enter FROSTBOUND"
            onSubmit={(displayName, avatarId) =>
              controller.completeOnboarding({ displayName, avatarId })
            }
          />
        </>
      );
    case "unverified":
      return (
        <MessageScreen title="Verify your email" onSignOut={signOut}>
          Your college email isn't verified yet. Sign out and sign in again with
          the emailed link.
        </MessageScreen>
      );
    case "ineligible":
      return (
        <AccessDeniedScreen
          title="Not on the guest list"
          message="This account isn't eligible to join FROSTBOUND. If you think that's a mistake, contact the event organisers with the email you used."
          onSignOut={signOut}
        />
      );
    case "unavailable":
      return (
        <MessageScreen title="Account unavailable" onSignOut={signOut}>
          This account can't be used right now. Contact the event organisers for
          help.
        </MessageScreen>
      );
    case "error":
      return (
        <>
          <h2>Something went wrong</h2>
          <p role="alert">{state.message}</p>
          <div className="actions">
            <button type="button" onClick={() => void controller.retry()}>
              Try again
            </button>
            <button type="button" className="secondary" onClick={signOut}>
              Sign out
            </button>
          </div>
        </>
      );
  }
}

function Screen({ controller }: { controller: SessionController }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  if (state.status === "ready")
    return <AuthenticatedApp me={state.me} controller={controller} />;
  return (
    <main className="fb-login">
      <SessionContent controller={controller} state={state} />
    </main>
  );
}

export function App({ controller }: { controller: SessionController | null }) {
  useEffect(() => controller?.start(), [controller]);

  return (
    <div className="fb-app-root">
      {controller ? (
        <AuthenticatedSession controller={controller} />
      ) : (
        <main className="fb-login">
          <p className="eyebrow">
            A Little World. A Thousand Little Moments. One Christmas.
          </p>
          <h1>FROSTBOUND</h1>
          <p role="alert">
            Sign-in isn't configured. Set the VITE_FIREBASE_* values described
            in .env.example.
          </p>
        </main>
      )}
    </div>
  );
}

function AuthenticatedSession({
  controller,
}: {
  controller: SessionController;
}) {
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const [walletProviderLoaded, setWalletProviderLoaded] = useState(false);

  useEffect(() => {
    if (state.status === "ready" || state.status === "onboarding") {
      setWalletProviderLoaded(true);
    }
  }, [state.status]);

  const screen = <Screen controller={controller} />;
  if (!walletProviderLoaded || !import.meta.env.VITE_PRIVY_APP_ID) {
    return screen;
  }
  return (
    <Suspense fallback={screen}>
      <LazyEmbeddedWalletProvider controller={controller}>
        {screen}
      </LazyEmbeddedWalletProvider>
    </Suspense>
  );
}
