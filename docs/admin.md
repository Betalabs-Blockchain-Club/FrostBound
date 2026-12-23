# Admin: game operations

`/admin` (open the ledger in the square). There is no admin sign-up: give an
existing account the Firebase custom claim `frostbound_roles: ["admin"]` with
the Admin SDK, then have it sign in again. Every `/v1/admin/game` call checks
that role on the server.

Setup for the administrator `admin@iiitkottayam.ac.in`:

1. In `.env`: `AUTH_ADMIN_EMAILS=<that address>`, its domain in
   `AUTH_ALLOWED_EMAIL_DOMAINS`, and the address in the participant allowlist.
   With `AUTH_ADMIN_EMAILS` set, the API honours the `admin` claim only for a
   Google-verified address on that list.
2. Sign in to FrostBound with that Google account once, so the Firebase user
   exists.
3. With Firebase Admin credentials in your environment
   (`GOOGLE_APPLICATION_CREDENTIALS`), run from `apps/api`:
   `npm run auth:grant-admin -- <address>` (a dry run), then add `--apply`
   (optionally `--audit-file <path>`). It sets the claim for that one user,
   keeps their other claims, and prints an audit line.
4. Sign out and in again. The role lives in the Firebase token, so it persists
   across logins and API restarts; no database migration is needed.

Run migration `0009_game_settings.sql` first. Without a database, changes are
lost when the API restarts.

Each change needs a reason and is recorded with who, when, before and after.
There is no way here to edit balances, levels or wallets.

- Only admins can preview or apply a stage; players see a read-only progress card.
- A manual village stage changes only what the village and tree show. Levels and
  achievements keep following real progress, and "Return to automatic" restores
  it.
- Other players see a change the next time their screen reloads that data.
- Quests already completed stay completed; edits to today's quests apply at once.
- New quests reuse an existing puzzle. New story missions pay no reward.
- A schedule overrides the server's feature flag for that event.
- Run one API instance: settings are cached in the process.
