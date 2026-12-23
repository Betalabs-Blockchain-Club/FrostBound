# Sign-in

Google, through Firebase Authentication, is the only way in. The API verifies
each ID token with the Firebase Admin SDK (project id only; no service account)
and accepts tokens from the Google provider only.

**Continue with Google** always shows Google's account chooser, so players can
switch accounts.

A player needs all of: a verified Google email, its domain in
`AUTH_ALLOWED_EMAIL_DOMAINS`, and the exact address in the file named by
`AUTH_ALLOWLIST_PATH` (edits apply without a restart). Admin access comes only
from the `frostbound_roles` custom claim, never from an address or domain.

## Firebase console

1. Authentication > Sign-in method: enable **Google** and pick a support email.
2. Disable **Email link** and **Email/Password**.
3. Authentication > Settings > User account linking: keep **Link accounts that
   use the same email**. This keeps a returning player's uid, data and claims.
4. Authentication > Settings > Authorized domains: `localhost`, then each
   production domain.
5. Google Cloud > APIs & Services > OAuth consent screen: set the app name and
   publish it (or add testers).

## Accounts made with email links

Gmail and Google Workspace addresses keep the same uid when the player first
uses Google. If Firebase ever issued a new uid for an email that already has a
player, the API refuses it ("Account unavailable") rather than create a second
player; fix the linking in the console.

Never set `FIREBASE_AUTH_EMULATOR_HOST`: the Admin SDK would trust unsigned
tokens, so the API refuses to start.
