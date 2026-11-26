import { useEffect, useState, useSyncExternalStore } from "react";
import {
  DEFAULT_AVATAR_ID,
  isAllowedAvatarId,
  type Me,
} from "@frostbound/contracts";
import {
  ConfirmEmailScreen,
  LinkSentScreen,
  SignInScreen,
} from "./features/auth/SignInScreens.js";
import { avatarLook } from "./features/profile/avatars.js";
import { ProfileForm } from "./features/profile/ProfileForm.js";
import type { SessionController } from "./session/sessionController.js";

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

/**
 * Placeholder home for a signed-in player. The application shell (FB-09)
 * and village map (FB-10) replace this; profile editing and sign-out move
 * into the shell's profile menu.
 */
function PlayerHome(props: { me: Me; controller: SessionController }) {
  const [editing, setEditing] = useState(false);
  const { player } = props.me;
  const look = avatarLook(player.avatarId);

  if (editing)
    return (
      <>
        <h2>Edit profile</h2>
        <ProfileForm
          initialName={player.displayName}
          initialAvatar={
            isAllowedAvatarId(player.avatarId)
              ? player.avatarId
              : DEFAULT_AVATAR_ID
          }
          submitLabel="Save changes"
          onCancel={() => setEditing(false)}
          onSubmit={async (displayName, avatarId) => {
            const result = await props.controller.updateProfile({
              displayName,
              avatarId,
            });
            if (result.ok) setEditing(false);
            return result;
          }}
        />
      </>
    );

  return (
    <>
      <div className="player-card">
        <span className="avatar" role="img" aria-label={look.label}>
          {look.symbol}
        </span>
        <div>
          <h2>Welcome, {player.displayName}</h2>
          <p className="note">The village opens here soon.</p>
        </div>
      </div>
      <div className="actions">
        <button type="button" onClick={() => setEditing(true)}>
          Edit profile
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => void props.controller.signOut()}
        >
          Sign out
        </button>
      </div>
    </>
  );
}

function Screen({ controller }: { controller: SessionController }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const signOut = () => void controller.signOut();

  switch (state.status) {
    case "loading":
      return <p role="status">Warming up…</p>;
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
    case "ready":
      return <PlayerHome me={state.me} controller={controller} />;
    case "unverified":
      return (
        <MessageScreen title="Verify your email" onSignOut={signOut}>
          Your college email isn't verified yet. Sign out and sign in again with
          the emailed link.
        </MessageScreen>
      );
    case "ineligible":
      return (
        <MessageScreen title="Not on the guest list" onSignOut={signOut}>
          This account isn't eligible to join FROSTBOUND. If you think that's a
          mistake, contact the event organisers with the email you used.
        </MessageScreen>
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

export function App({ controller }: { controller: SessionController | null }) {
  useEffect(() => controller?.start(), [controller]);

  return (
    <main>
      <p className="eyebrow">
        A Little World. A Thousand Little Moments. One Christmas.
      </p>
      <h1>FROSTBOUND</h1>
      {controller ? (
        <Screen controller={controller} />
      ) : (
        <p role="alert">
          Sign-in isn't configured. Set the VITE_FIREBASE_* values described in
          .env.example.
        </p>
      )}
    </main>
  );
}
