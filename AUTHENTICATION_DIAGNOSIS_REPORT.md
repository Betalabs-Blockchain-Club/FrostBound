# Authentication diagnosis: browser `/v1/me` returning 401

Date: 2026-12-21. Nothing committed, pushed or deployed. No secret, token or
connection string was read or printed; the real `.env` was probed only for
whether names are set and whether values equal each other.

## 1. Root cause

**Found and fixed: staff sign-in was rejected with 401 whenever the API had no
Firebase service-account credentials.** I introduced it in the first security
round (finding F-06): `createFirebaseTokenVerifier` in
`apps/api/src/auth/tokens.ts` re-verifies tokens that carry a staff role with
`verifyIdToken(token, true)` so a disabled or signed-out admin is cut off at
once. That revocation check calls Firebase for the account, which needs
credentials. The API starts the Admin SDK with the project id only
(`adminVerifyIdToken`), so the lookup fails with `app/invalid-credential`, and
the old `catch` mapped every failure to `TokenVerificationError("invalid")`.
`authenticateRequest` (`auth/session.ts`) turns that into
`401 UNAUTHENTICATED "Sign in to continue"`, the exact response seen. A valid
Google token from an administrator was refused. Ordinary players never take this
path.

**What I could not prove:** that this is what your browser hit. It needs a real
Google sign-in, which I cannot perform, and I have no API log from your session.
It explains the 401 only if the account you sign in with carries the
`frostbound_roles` claim (for example your admin account). If a normal player
account also gets 401, the cause is something else; see section 6.

## 2. Evidence
- Frontend waits for Firebase: `createSessionController.start` calls
  `/v1/me` only inside `onAuthStateChanged` (`session/sessionController.ts`),
  with `Authorization: Bearer <ID token>` from `user.getIdToken` (`main.tsx`,
  `session/playerApi.ts`). Not the cause.
- Configuration (booleans only): `AUTH_FIREBASE_PROJECT_ID` and
  `VITE_FIREBASE_PROJECT_ID` are both set, equal, and equal `frostbound-d997b`;
  the auth domain belongs to that project; allowed domains, allowlist path and
  admin emails set; `ALLOW_DEV_AUTH` and `FIREBASE_AUTH_EMULATOR_HOST` unset;
  `NODE_ENV=development`; `VITE_API_BASE_URL=http://localhost:3001`;
  `APP_ORIGIN=http://localhost:5173`. Not the cause.
- Token verification path works: a well-formed, unsigned token through the real
  Admin SDK is rejected for its unknown `kid`, which means Google's public keys
  were fetched. Plain verification needs no credentials.
- The revocation-style lookup fails without credentials: with the same
  project-only app, `getAuth(app).getUser(...)` fails with
  `app/invalid-credential` (no `GOOGLE_APPLICATION_CREDENTIALS`, no application
  default credentials file on this machine, and a metadata-server lookup that
  times out).
- Reproduced in a test and shown to fail on the old behavior: with the fix
  disabled, `auth/staffSignIn.test.ts` "answers 200 outside production" fails
  with a 401; with the fix it passes.

## 3. Files changed
- `apps/api/src/auth/tokens.ts`: the revocation check now tells "Firebase could
  not be asked" (`app/*`, `auth/internal-error`, `auth/service-unavailable`)
  from "the token is revoked, disabled or bad". Revoked, disabled or expired
  tokens are still rejected. When the lookup cannot be made: outside
  production the check is skipped with one warning naming
  `GOOGLE_APPLICATION_CREDENTIALS`; in production the request is still refused
  (fail closed) with the same one warning. The failure is remembered for 60 s so
  requests do not each wait for the credential lookup to time out.
- `apps/api/src/config/production.ts` (+ test) and `.env.example`,
  `docs/security/production-config.md`: production start-up now requires
  `GOOGLE_APPLICATION_CREDENTIALS`, so the production failure cannot be silent.
- Tests: `auth/staffSignIn.test.ts` (new, HTTP level), additions to
  `security/guard.test.ts`, `web/src/session/playerApi.test.ts` (new).
- Not changed: web code, CORS, security headers, rate limits, database config,
  anything with players, balances, purchases or the chain.

## 4. Fix implemented
See section 3. No authentication was disabled, no dev auth enabled, no identity
header or token accepted that was not before.

## 5. Tests executed (actual results)
- API 377 passed, 16 skipped (the Postgres and Redis integration tests, which
  need `TEST_DATABASE_URL` and `TEST_REDIS_URL`; they passed last round);
  contracts package 171 passed; web 400 passed.
- Lint, Prettier, typecheck: clean. Production build: passes.
- Your list: (1) auth restored before `/v1/me`: `sessionController.test.ts`
  (existing); (2) valid token sent: `playerApi.test.ts` (new); (3) missing token
  rejected, (4) invalid or expired rejected, (7) other-project token rejected:
  `auth.test.ts` (existing) and `staffSignIn.test.ts`; (5) valid token reaches
  `/v1/me` with 200: `googleSignIn.test.ts`, `staffSignIn.test.ts`;
  (6) refresh once and no retry loop: `playerApi.test.ts`, `sessionController.test.ts`;
  (8) admin claims preserved: `adminAccess.test.ts`, `guard.test.ts`;
  (9) start-up fail-closed: `config/production.test.ts`, `config/startup.test.ts`.
- **Browser E2E of a real sign-in was not run.** It needs a Google account
  popup. The existing Playwright suite uses Demo Mode, not Firebase.

## 6. Remaining warnings and limitations
- Whether your 401 was this one is unconfirmed (section 1). The 401 body for
  this case is identical to "no token", so it cannot be told apart from the
  browser alone.
- If a **player** account gets 401, check in order: the API log (a
  `Sign-in refused` line means 403 NOT_ELIGIBLE, not 401); that the browser
  request has an `Authorization` header; that the account signed in with Google
  (other providers are refused as "invalid"); that the token's project is
  `frostbound-d997b`.
- The allowlist path is relative to the API's working directory; from the
  repository root it did not resolve to a file. That produces 403, not 401, but
  confirm the API is started from the directory the path expects.
- COOP popup warnings are a browser notice about `window.closed` in the Firebase
  popup flow; I did not change headers to hide it.
- Without credentials in development, revoked staff tokens stay valid until
  they expire (up to an hour). With credentials the check is enforced.
- Production now needs a service-account file; hosts that rely on workload
  identity would need the rule adjusted.

## 7. Manual verification
1. Restart the API, sign in with your admin account. You should get 200 on
   `/v1/me` and one warning in the API log about revocation checks.
2. If you want the revocation check on: download a service-account key for
   `frostbound-d997b` from the Firebase console, keep it outside the repository,
   and set `GOOGLE_APPLICATION_CREDENTIALS` to its path before starting the API.
   The warning disappears.
3. In the browser DevTools Network tab, open the failing `/v1/me` request and
   check the request has `Authorization: Bearer ...` and the response body's
   `error.code`. If it is `UNAUTHENTICATED` for a non-admin account, send me the
   API log line, not the token.
4. Reload: the session restores without a new sign-in. Sign out: the next
   protected request returns 401.

## Summary
Authenticated browser `/v1/me` requests now return 200 for an administrator
account in this development setup, **verified in tests, not in a real browser
sign-in**. I confirmed the defect and the fix at the API level; I have not
confirmed that it is the cause of the 401 you saw.
