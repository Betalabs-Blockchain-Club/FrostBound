# Plan for moving the scratch release candidate into the original repository

Status: plan only. Nothing here has been applied. The original repository was only read.

## What differs (measured, `diff -rq` on 2026-12-23, excluding `node_modules`, `dist`, build output and `.git`)

- 65 files exist in both trees with different content.
- The scratch tree adds: the API load-test tool, audit and purchase HTTP tests, the Redis outage test, `src/test-support/dropDatabase.ts`, `focusReturn.ts`, `moveInput.ts` and its test, three production docs, and the raw model fixture at `apps/web/test/fixtures/polyfork/scene.glb`.
- The scratch tree drops the Secret Santa, Observatory and post-office work and the large asset folders, so most differing files in `observatory/`, `post-office/`, `optional-features`, `community/`, `demo/` and `sessionController` are **not** changes to port; they are the original's extra features.
- The patch `scratch-diff.patch` (against scratch HEAD `1e33b3b`) is the full scratch change set, not an original-to-scratch diff. Do not apply it to the original as it stands.

## Order of work (each step ends with the named check)

1. **Branch.** Create a new local branch from `9fdb795` in the original. Check: `git status` shows the same 302 entries before and after branching.
2. **Test-only and tooling files first** (no behaviour change): `apps/api/src/test-support/dropDatabase.ts`, the new `*.test.ts` files, `apps/api/scripts/loadtest/`, `docs/production/*`. Check: `npm run typecheck`.
3. **Receipt publisher final-settle fix** (`receipts/publisher.ts`, `publisher.db.test.ts`, `receiptTestKit.ts`, `routes.ts`). Check: receipts tests with the local Postgres container (126 expected).
4. **Security layer** (`security/guard.ts`, `store.ts`, `config/production.ts`, `config/features.ts`, `server.ts`, admin `audit.ts`, tests, migration `0013_admin_audit_log.sql`). `server.ts` and `features.ts` also hold Secret Santa and Observatory wiring in the original, so take **hunks, not whole files**. Check: API suite 475 expected, plus a grep for `santa`, `secret-santa` and `observatory` in the staged diff, which must be empty.
5. **Web fixes**, one commit each, with their tests: the shader uniform in `DecorationLayer.tsx`; `moveInput.ts` and the `NavigationSurface` call; `navigation.ts` obstacle index; `FeatureSurface.tsx`, `focusReturn.ts` and the `AuthenticatedApp.tsx` `navigate()` line; the two `role="group"` additions in `Village3DScreen.tsx`; the full `village-3d.css`. Check: web unit tests (157) and the targeted Playwright tests.
6. **Assets.** In the original, move `public/assets/polyfork/kit-christmas-village-fbc27a/scene.glb` to `apps/web/test/fixtures/polyfork/scene.glb` and update `locations.test.ts`. The original shows the raw `.glb` files as deleted in `git status` already (`D` entries), so check the working tree before moving anything and do not restore or delete anything by command. Check: `locations.test.ts`, and no file over 10 MB under `public/`.
7. **e2e spec.** Port the scratch spec changes (Frosty walk, shader test, panel focus test, stage-aware admin test, mobile hotspot fix) into the original `village.spec.ts` **without touching the four `test.skip(` calls** at lines 4427, 4520, 4580 and 4627. Check: `grep -c 'test.skip('` equals the original count (10), and the four gated tests still skip without their environment variables.
8. **Full verification** on the new branch: typecheck, ESLint, Prettier, builds, API, Hardhat (47), contracts package (114), web, then both Playwright projects on the GPU config.

## Conflicts to expect

`server.ts`, `config/features.ts`, `package.json` (API and web), `package-lock.json`, `AuthenticatedApp.tsx`, `Village3DScreen.tsx`, `village.spec.ts`, `harness.tsx`, `.env.example`, `.gitignore`. Each differs in the original for reasons beyond this work.

## Migrations

Scratch needs 0001 to 0013 (0010 to 0013 are receipts, publishing, outbox, audit log). The original also has `0014` (Secret Santa). **0014 must not be applied or carried over.** Which migrations Neon's Development branch has applied was not checked; compare `schema_migrations` on a Neon branch before applying anything.

## Deleted or moved assets

`kit-christmas-village-fbc27a.glb` (unreferenced duplicate) and `.../scene.glb` (raw 38.7 MB, test-only) leave `public/`. Keep the raw copy at the fixture path; the duplicate is kept at `scratchpad/raw-backup/`.

## Not to import

Secret Santa (API, web, migration 0014), Observatory, post-office changes, any `.env`, `.audit.py`, `.omc/`, `CLAUDE.MD`.
