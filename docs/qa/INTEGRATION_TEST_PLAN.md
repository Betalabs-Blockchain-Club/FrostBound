# Integration and release test plan

This plan captures coverage required by issues #30–#34. The core village and
player-space routes now have API-level HTTP integration coverage plus focused
UI rendering tests; this is not a substitute for an authenticated browser
journey against the eventual durable deployment. Keep production secrets out
of test setup.

## Implemented issue evidence

| Issue   | Executable coverage                                                                                                                                               | Remaining release evidence                                                      |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| #16     | Community feed, idempotent reactions, rate-limited reports, moderator-only hide/dismiss and UI rendering tests.                                                   | Live moderation escalation and retention procedures; durable repositories.      |
| #9      | `AppShell.test.tsx` checks desktop/mobile navigation landmarks, route links, focus skip link, not-found and access-denied states.                                 | Browser viewport and keyboard walkthrough.                                      |
| #10     | `VillageScreen.test.tsx` verifies manifest-backed hotspots and the accessible location list.                                                                      | Browser hotspot alignment review at supported viewports.                        |
| #11     | `player-spaces.test.ts` exercises public state over HTTP, rejects client writes and verifies progression-driven tree-state updates.                               | Durable shared-state store and deployment verification.                         |
| #12     | `player-spaces.test.ts` exercises catalogue and owner-scoped inventory endpoints; no client grant route exists.                                                   | Durable ownership storage and browser empty/catalogue review.                   |
| #13     | `player-spaces.test.ts` checks owned-item/anchor validation, owner isolation, rejection cases and read-after-write configuration.                                 | Browser cottage interaction and durable-store restart test.                     |
| #14     | `player-spaces.test.ts` checks draft creation, owner-only reads/writes, editing, deletion and unauthenticated denial.                                             | Durable private-store and retention review.                                     |
| #15     | `player-spaces.test.ts` checks visibility validation, private feed exclusion, anonymous identity omission and submission limits.                                  | Moderation policy and browser visibility-choice review.                         |
| #17–#20 | Activity/quest, tree, leaderboard and achievement service tests plus authenticated screens.                                                                       | Organizer approval of reward/pricing tuning and browser journey.                |
| #21     | Wallet binding and SIWE validation/security tests; embedded-wallet JWT/JWKS, existing-wallet reuse, quote-bound sponsorship policy tests and wallet setup screen. | Privy dashboard validation, durable wallet-binding storage and Amoy rehearsal.  |
| #22     | Allocation caps, role checks, pause and idempotency tests; claim route fails closed unless enabled.                                                               | Organizer approval, signer custody, gas reserve and protected-signer rehearsal. |
| #23–#24 | Catalogue, quote and server-verified idempotent fulfillment tests; purchase routes fail closed unless enabled.                                                    | Payment router deployment, Amoy verification and organizer approval.            |
| #25–#26 | Chain normalization, reorg/reconciliation and privacy projection tests; authenticated Observatory screen.                                                         | Durable RPC/indexer/checkpoint deployment and recovery rehearsal.               |
| #27     | Staff roles from verified custom claims, admin authorization and audit tests/UI.                                                                                  | Production identity assignment and operational review.                          |
| #28–#29 | Default-off flags and API/UI coverage for Post Office, Secret Santa, Kitchen and cottage visits.                                                                  | Durable storage and feature-specific moderation/privacy approval.               |

## Required journeys

| Issue | Scenario                                                                  | Required assertions                                                                                                                                                                                                                                                                                                        | Dependencies | Status                                                                                                  |
| ----- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------- |
| #30   | Eligible college email sign-in → onboarding → village → reload → sign-out | Eligibility enforced; exactly one player identity; wallet not required; session restored; sign-out clears session                                                                                                                                                                                                          | #7–#10       | Browser E2E pending authenticated test harness                                                          |
| #31   | Cottage, diary, wishes and activity                                       | Owned item and compatible fixed anchor required; another player cannot read private diary; visibility respected; reward server-authoritative and duplicate-safe; paid actions add no score                                                                                                                                 | #13–#19      | API HTTP integration covered; full browser E2E pending                                                  |
| #32   | Wallet, allocation and purchase abuse cases                               | Reject invalid/replayed SIWE; embedded auth is eligible-player-only; sponsorship accepts only exact quote-derived router calls on Amoy; parallel claims allocate once; restart does not blindly rebroadcast; wrong sender/recipient/amount/chain/reference rejected; duplicate fulfillment once; pause/reconciliation safe | #21–#24      | API/web abuse tests are present; provider dashboard policy, Amoy and protected-signer rehearsal pending |
| #33   | Indexer recovery, admin and privacy                                       | Restart from checkpoint/backfill; public transaction projection excludes identity; player denied admin; sensitive admin actions audited                                                                                                                                                                                    | #25–#27      | API, privacy and role tests are present; durable indexer deployment and recovery rehearsal pending      |
| #34   | Responsive, accessibility and performance                                 | Desktop/mobile destinations; map list alternative; visible logical keyboard focus; reduced motion; no critical overflow/blocker; record measured performance                                                                                                                                                               | Core UI      | Browser/device and measured performance review pending                                                  |

## Test implementation rules

- Use deterministic fixtures and isolated test data; never use participant production records.
- Exercise authorization at the API boundary, including direct API requests that bypass the UI.
- For retries, duplicate requests and worker restarts, assert resulting state and ledger entries, not only HTTP responses.
- Use a local chain/emulator or Amoy test wallet for chain integration. Never expose signer material to browser tests or CI logs.
- Keep purchase and allocation suites disabled unless their dedicated test environment is configured; ordinary CI must still run without secrets.
- Capture viewport, browser, build revision and test result for the accessibility/performance review. Record unresolved blockers rather than calling them passed.

## Exit evidence

For each issue, attach the passing CI run and a short evidence note to the release review. #34 additionally records device/browser coverage, reduced-motion behavior, keyboard path, overflow findings and measured performance. A planned test is not a passing test.
