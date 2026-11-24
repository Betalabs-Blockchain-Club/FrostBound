# FROSTBOUND — GitHub Issue Backlog (40 Modular Issues)

**Basis:** FROSTBOUND project specification and modular implementation plan.  
**Goal:** A practical backlog of roughly 40 contributor-sized issues, designed to let multiple people work in parallel with as few hard dependencies as possible.

> These are issue drafts. They have not been created in GitHub. Use the IDs below as suggested issue references; GitHub will assign its own issue numbers.

## Working rules

1. Each issue owns one coherent deliverable, not a whole implementation phase.
2. Frontend issues should use mock data/contracts where backend work is not ready.
3. Backend issues should expose documented APIs and seed/fixture data for frontend work.
4. Avoid multiple contributors editing the same schema or shared component simultaneously.
5. Wallet, allocation, and purchase features must remain separate from the wallet-free core game.
6. Treat unresolved organizer decisions as blockers only for the affected feature, not for unrelated work.

### Suggested labels

- Areas: `foundation`, `design`, `frontend`, `backend`, `auth`, `village`, `inventory`, `community`, `gameplay`, `blockchain`, `payments`, `observatory`, `admin`, `qa`
- Types: `feature`, `chore`, `design`, `testing`, `documentation`
- Priorities: `P0`, `P1`, `P2`

---

# 40 proposed issues

## Foundation and shared contracts

### FB-01 — Set up repository structure and development tooling
**Labels:** `foundation`, `chore`, `P0`

Create the frontend/backend/shared-code structure and configure package scripts, TypeScript, linting, formatting, and local development instructions.

**Acceptance criteria**
- Frontend and backend can be installed and started independently.
- Shared types/validation package has a clear location.
- Lint, format, type-check, and build commands are documented.
- `.env.example` contains safe placeholders only.
- No secrets or production credentials are committed.

**Dependencies:** None.

### FB-02 — Define shared domain contracts and API conventions
**Labels:** `foundation`, `backend`, `documentation`, `P0`

Define the common data shapes and API response/error conventions used across modules.

**Include**
- Player/public profile, inventory item, resource balance, village location, decoration anchor, activity, wallet status, purchase quote, and chain transaction.
- Standard error shape, pagination, request IDs, and validation conventions.
- Example request/response fixtures.

**Acceptance criteria**
- Frontend and backend can use the same contracts.
- Public and private player fields are clearly separated.
- Contracts have basic validation/tests and examples.
- Cross-module interfaces are documented before parallel implementation.

**Dependencies:** FB-01.

### FB-03 — Add CI pipeline and test scaffolding
**Labels:** `foundation`, `qa`, `chore`, `P0`

Add pull-request checks and reusable test setup for the project.

**Acceptance criteria**
- CI runs lint, type checking, tests, and production builds.
- Frontend and backend have working test commands.
- A failed required check is visible on the pull request.
- CI does not require production secrets for ordinary tests.

**Dependencies:** FB-01.

## Design and authored assets

### FB-04 — Create FROSTBOUND design system and reusable UI components
**Labels:** `design`, `frontend`, `P1`

Define visual tokens and implement reusable buttons, cards, dialogs, panels, inputs, badges, and common loading/empty/error states.

**Acceptance criteria**
- Tokens cover colour, typography, spacing, borders, and shadows.
- Components use tokens rather than hard-coded one-off styles.
- Keyboard focus and disabled states are supported.
- A component showcase or demo route is available.

**Dependencies:** FB-01. Can use placeholder branding/art.

### FB-05 — Produce fixed village map and location manifest
**Labels:** `design`, `village`, `P1`

Prepare the authored isometric village map and a machine-readable manifest of its locations and hotspots.

**Acceptance criteria**
- Map remains a fixed authored environment; no terrain/building editing is introduced.
- Every core location has a stable ID, label, and hotspot definition.
- Coordinate reference dimensions and scaling behavior are documented.
- Optimized map asset and fallback placeholder are provided.

**Dependencies:** None; coordinate manifest format with FB-02.

### FB-06 — Prepare cottage, decoration, and anchor assets
**Labels:** `design`, `inventory`, `P1`

Prepare cottage visuals, decoration item assets, and the fixed decoration-anchor manifest.

**Acceptance criteria**
- Cottage has a fixed authored layout.
- Each decoration anchor has a stable ID and allowed item categories.
- Decoration assets follow a documented naming/size convention.
- No free-positioning or player-created building assets are introduced.

**Dependencies:** None; coordinate item/anchor IDs with FB-02.

## Authentication and player identity

### FB-07 — Implement college email authentication and eligibility checks
**Labels:** `auth`, `backend`, `P0`

Integrate the selected authentication provider and enforce college-email verification and participant eligibility on the backend.

**Acceptance criteria**
- Backend validates auth tokens and rejects expired/invalid sessions.
- Eligibility/allowlist checks happen server-side.
- Allowlist contents are not exposed to clients.
- Wallet connection is not required to sign in.

**Dependencies:** Authentication provider and eligibility policy decision; FB-02.

### FB-08 — Implement player profile, onboarding, and session restoration
**Labels:** `auth`, `frontend`, `backend`, `P1`

Create a stable player record and the onboarding/profile experience.

**Acceptance criteria**
- Player creation is idempotent.
- User can choose an allowed display name/avatar.
- Returning sessions restore the player experience.
- Public profile response excludes email and private wallet association.
- User can sign out and handle expired sessions.

**Dependencies:** FB-07, FB-02. Frontend can begin with mock auth/player data.

## Village experience

### FB-09 — Build application shell, navigation, and responsive layouts
**Labels:** `frontend`, `village`, `P1`

Build the authenticated app shell, route structure, desktop navigation, and mobile navigation.

**Acceptance criteria**
- Core destinations have route placeholders.
- Desktop and mobile navigation are usable.
- Loading, not-found, and access-denied states are handled.
- Feature screens can be added without changing the app shell.

**Dependencies:** FB-04. Can use mock player state.

### FB-10 — Implement interactive village map and location panels
**Labels:** `village`, `frontend`, `P1`

Render the fixed map, interactive hotspots, and reusable location detail panels.

**Acceptance criteria**
- Hotspots use stable IDs from the location manifest.
- Selecting a hotspot opens the correct location panel.
- Map scaling does not misalign hotspots.
- A keyboard-accessible location list provides an alternative to map interaction.
- No free map editing is possible.

**Dependencies:** FB-05, FB-09. Use static/mock location data initially.

### FB-11 — Implement village state and shared-space visual updates
**Labels:** `village`, `backend`, `frontend`, `P2`

Expose public village state and connect shared-space visuals to server-authoritative state.

**Acceptance criteria**
- Read API returns approved location and visual-state identifiers.
- Shared-space changes are driven by validated backend state.
- Clients cannot submit arbitrary visual states.
- Mock/seed state is available for development.

**Dependencies:** FB-02, FB-05. Can start with fixtures before gameplay services are ready.

## Cottage and inventory

### FB-12 — Implement inventory and item catalogue
**Labels:** `inventory`, `backend`, `frontend`, `P1`

Create the item catalogue and authenticated player's inventory read experience.

**Acceptance criteria**
- Catalogue items have stable IDs, categories, and anchor compatibility.
- Inventory API returns only the current player's owned items.
- Empty inventory and unavailable items are represented.
- Frontend inventory screen works with fixtures.
- Client cannot grant or modify item ownership.

**Dependencies:** FB-02, FB-06, FB-08.

### FB-13 — Implement cottage preview and decoration placement
**Labels:** `inventory`, `frontend`, `backend`, `P1`

Render the cottage with fixed anchors and support placing, replacing, and removing owned decorations.

**Acceptance criteria**
- Placement uses anchor IDs, never arbitrary coordinates.
- Backend validates item ownership and anchor compatibility.
- A player cannot edit another player's cottage.
- Decoration configuration persists after refresh.
- Invalid anchors and incompatible items are rejected.

**Dependencies:** FB-06, FB-12.

## Diary, wishes, and community content

### FB-14 — Implement private diary
**Labels:** `community`, `backend`, `frontend`, `P1`

Build private diary entry creation, editing, deletion, and diary UI.

**Acceptance criteria**
- Diary is private by default.
- Only the owner can read or modify private entries.
- Private diary content is stored off-chain.
- No automatic publishing occurs.
- UI supports drafts, saved entries, and empty/error states.

**Dependencies:** FB-08, FB-02.

### FB-15 — Implement Wishing Well and visibility controls
**Labels:** `community`, `backend`, `frontend`, `P1`

Implement wish submission and display with private, public, and anonymous-public visibility options.

**Acceptance criteria**
- Visibility is validated server-side.
- Anonymous public wishes do not expose player identity.
- Private wishes are inaccessible to other players.
- Rate limits and basic spam controls exist.
- UI clearly communicates the selected visibility.

**Dependencies:** FB-08, FB-02.

### FB-16 — Implement public feed, reporting, and moderation
**Labels:** `community`, `admin`, `backend`, `frontend`, `P1`

Implement public content feed, supportive reactions, reporting, and a basic moderator review interface.

**Acceptance criteria**
- Feed contains only explicitly public content.
- Duplicate reactions and spam are limited.
- Users can report public content.
- Moderator actions are role-protected and audited.
- Moderator tools do not provide routine access to private diary entries.

**Dependencies:** FB-15; admin role contract can be mocked initially.

## Activities and progression

### FB-17 — Define activities, quests, and reward rules
**Labels:** `gameplay`, `backend`, `documentation`, `P1`

Create the activity/quest catalogue and document requirements, limits, and eligible free rewards.

**Acceptance criteria**
- Activities and quests have stable IDs.
- Daily limits and reward rules are explicit.
- Reward values are server-authoritative.
- Paid purchases never grant leaderboard points.
- Fixture catalogue is available to UI contributors.

**Dependencies:** FB-02; organizer approval for scoring/economy rules.

### FB-18 — Implement free activities, quests, and resource ledger
**Labels:** `gameplay`, `backend`, `P1`

Implement activity completion, quest progress, and auditable free-resource updates.

**Acceptance criteria**
- Backend validates activity completion.
- Duplicate completion cannot grant rewards twice.
- Per-player/daily caps are enforced.
- Resource changes are recorded with source/reason.
- Client cannot choose reward amounts or edit balances.

**Dependencies:** FB-08, FB-17.

### FB-19 — Build activities, quests, and resource UI
**Labels:** `gameplay`, `frontend`, `P1`

Build activity catalogue, quest cards, progress display, and resource balance UI.

**Acceptance criteria**
- Works with mock API responses.
- Shows available, completed, capped, and unavailable states.
- Clearly distinguishes free resources from POL.
- No reward or score is calculated authoritatively in the client.

**Dependencies:** FB-04, FB-17. Can begin before FB-18 using fixtures.

### FB-20 — Implement shared tree, community milestones, leaderboard, and achievements
**Labels:** `gameplay`, `backend`, `frontend`, `P1`

Implement shared-tree contributions, milestone state, contribution-based leaderboard, and achievement display.

**Acceptance criteria**
- Contributions use eligible free resources and are idempotent.
- Milestones are driven by server-side thresholds.
- Leaderboard points derive from approved gameplay events only.
- Paid purchases award zero points.
- Public leaderboard excludes email and private wallet data.
- Achievements are awarded by the backend.

**Dependencies:** FB-18; visual map integration can follow later.

## Wallet and POL allocation

### FB-21 — Implement wallet connection and SIWE verification
**Labels:** `blockchain`, `auth`, `frontend`, `backend`, `P1`

Integrate the chosen wallet connector and verify wallet ownership using SIWE.

**Acceptance criteria**
- Supports Polygon Amoy (`chainId: 80002`).
- Backend issues short-lived single-use nonces.
- Backend validates domain, chain, nonce, expiry, and signature.
- Verified wallet is bound to the authenticated player under the approved policy.
- No seed phrase or private key is requested.
- Core game remains usable without a wallet.

**Dependencies:** Wallet connector and wallet-binding policy decisions; FB-07, FB-02.

### FB-22 — Implement one-time POL allocation workflow
**Labels:** `blockchain`, `backend`, `admin`, `P0`

Implement eligible-player claim, durable queue, protected signer integration, transfer tracking, and admin pause/reconciliation for one-time POL distribution.

**Acceptance criteria**
- Allocation requires eligible player and verified wallet.
- Per-player claim is idempotent and duplicate transfers are prevented.
- Queue and worker survive restarts; nonce handling is serialized.
- Signer key is never exposed to frontend or committed to source.
- Transfer status and transaction hash are persisted and reconciled.
- Admin can pause new distributions.
- Allocation amount, participant cap, event wallet, signer custody, and gas reserve are approved before enabling.
- Proposed `0.001 POL` remains unconfirmed until organizer approval.

**Dependencies:** FB-21 and explicit organizer/signer decisions.

## Market and purchases

### FB-23 — Implement market catalogue, pricing, and purchase quote
**Labels:** `payments`, `backend`, `frontend`, `P1`

Implement market browsing and server-issued purchase quotes.

**Acceptance criteria**
- Catalogue and prices are server-authoritative.
- Prices use integer wei internally.
- `1 Play Money = 0.005 POL` is used only as the approved display convention.
- Quote is bound to player, verified wallet, item, amount, recipient, chain, reference, and expiry.
- UI displays item price and gas separately.
- Client cannot alter amount or recipient.

**Dependencies:** FB-21 and approved catalogue/pricing decisions.

### FB-24 — Implement payment verification and item fulfillment
**Labels:** `payments`, `blockchain`, `backend`, `P0`

Verify on-chain payment against the quote and grant the purchased item only after backend verification.

**Acceptance criteria**
- Payment-reference architecture is selected and tested on Amoy.
- Native POL transfer matching by amount/time alone is not treated as sufficient proof.
- Sender, recipient, exact amount, chain, receipt, and reference are verified.
- Client-provided transaction hash is only a hint, not proof.
- Fulfillment is idempotent and survives browser closure.
- Paid purchases award zero leaderboard points.
- Unmatched/expired/failed transactions can be reconciled.

**Dependencies:** FB-23 and explicit payment-reference architecture decision.

## Blockchain Observatory

### FB-25 — Build Amoy chain indexer and transaction data service
**Labels:** `observatory`, `blockchain`, `backend`, `P1`

Implement RPC ingestion, durable checkpoints, transaction/receipt normalization, gas calculation, and backfill.

**Acceptance criteria**
- Uses configured Polygon Amoy RPC provider and fallback.
- Indexer resumes from durable checkpoints.
- Duplicate ingestion and backfill are idempotent.
- Gas fee is calculated from gas used and effective gas price.
- Confirmation/reorg policy is documented.
- Fixture transactions are available for local development.

**Dependencies:** RPC provider decision; FB-02.

### FB-26 — Build Transaction Observatory UI and APIs
**Labels:** `observatory`, `frontend`, `backend`, `P2`

Expose a public event feed and personal transaction history with transaction details.

**Acceptance criteria**
- Public feed excludes email and private identity associations.
- Personal transaction list is scoped to authenticated player.
- Explorer links target Polygon Amoy.
- UI separates chain confirmation from game fulfillment status.
- Loading, empty, and error states are supported.

**Dependencies:** FB-25; allocation/purchase association data can be integrated when available.

## Admin, deployment, and quality

### FB-27 — Implement admin roles, audit logs, and admin shell
**Labels:** `admin`, `backend`, `frontend`, `P1`

Create role-based admin access, audit logging, and the admin application shell.

**Acceptance criteria**
- Admin/moderator permissions are enforced server-side.
- Normal players cannot access admin APIs.
- Sensitive actions record actor, target, reason, and timestamp.
- Frontend uses module APIs rather than direct database writes.
- Admin shell can use mock module data initially.

**Dependencies:** FB-01, FB-02, FB-07.

### FB-28 — Implement optional Post Office and Secret Santa
**Labels:** `community`, `feature`, `P2`

Implement the optional greeting/gift Post Office and opt-in Secret Santa matching as separately gated features.

**Acceptance criteria**
- Both features can be independently disabled.
- Sending/receiving is authenticated and privacy-safe.
- Secret Santa is opt-in and never matches a participant to themselves.
- Assignments remain private.
- Report/block controls are respected.

**Dependencies:** FB-08; feature flags can be added as a simple configuration if not ready.

### FB-29 — Implement optional Kitchen and cottage visiting
**Labels:** `gameplay`, `village`, `feature`, `P2`

Implement optional shared Kitchen contributions and public cottage visiting.

**Acceptance criteria**
- Kitchen uses free-resource contributions with server validation and duplicate prevention.
- Cottage visits expose only public cottage/profile data.
- Private inventory and diary data are not exposed.
- Both features can be disabled independently.

**Dependencies:** FB-13, FB-18.

### FB-30 — Add end-to-end tests for core wallet-free journey
**Labels:** `qa`, `testing`, `P0`

Test college email login through player onboarding, village exploration, and session restoration without a wallet.

**Acceptance criteria**
- Eligibility and authentication are enforced.
- Player is created only once.
- Village exploration works without wallet connection.
- Session restoration and sign-out work.

**Dependencies:** FB-07–FB-10.

### FB-31 — Add end-to-end tests for cottage, diary, wishes, and activities
**Labels:** `qa`, `testing`, `P1`

Test the core player features and their security boundaries.

**Acceptance criteria**
- Decoration requires ownership and compatible fixed anchors.
- Private diary cannot be read by another player.
- Wish visibility rules are respected.
- Activity rewards are server-authoritative and duplicate-safe.
- Paid purchase pathways are not involved in free scoring.

**Dependencies:** FB-13–FB-19.

### FB-32 — Add blockchain allocation and purchase security tests
**Labels:** `qa`, `blockchain`, `payments`, `testing`, `P0`

Test wallet verification, allocation safety, purchase verification, and idempotent fulfillment.

**Acceptance criteria**
- Invalid/replayed SIWE signatures are rejected.
- Concurrent claims cannot double-allocate.
- Worker restart does not blindly resend a transfer.
- Wrong sender/recipient/amount/chain/reference is rejected.
- Duplicate purchase cannot grant twice.
- Pause and reconciliation procedures are tested.

**Dependencies:** FB-21–FB-24.

### FB-33 — Add Observatory, admin, and privacy tests
**Labels:** `qa`, `observatory`, `admin`, `testing`, `P1`

Test indexer recovery, privacy-safe transaction projections, admin permissions, and audit coverage.

**Acceptance criteria**
- Indexer recovers from checkpoint and backfill.
- Public transaction feed excludes private identity data.
- Normal players cannot access admin routes/APIs.
- Sensitive admin operations are audited.

**Dependencies:** FB-25–FB-27.

### FB-34 — Complete responsive, accessibility, and performance review
**Labels:** `qa`, `frontend`, `testing`, `P1`

Review the core experience across desktop/mobile, keyboard navigation, reduced motion, and performance.

**Acceptance criteria**
- Core destinations work on desktop and mobile.
- Map has an accessible list alternative.
- Keyboard focus is visible and logical.
- Reduced-motion preference is respected.
- No critical mobile overflow or interaction blocker remains.

**Dependencies:** Core UI issues.

### FB-35 — Prepare deployment, monitoring, backup, and rollback runbook
**Labels:** `foundation`, `admin`, `documentation`, `P1`

Document environment setup, deployment, monitoring, backups, rollback, and incident procedures.

**Acceptance criteria**
- Deployment steps are reproducible.
- Secrets and environment variables are documented safely.
- Backup/restore and rollback steps are tested or rehearsed.
- RPC/indexer health and backend errors are monitored.
- Wallet allocation and purchase processing can be paused during an incident.

**Dependencies:** Hosting and provider decisions.

### FB-36 — Run launch-readiness review and enable approved features
**Labels:** `qa`, `P0`

Run the final launch checklist for the features selected for the event.

**Acceptance criteria**
- Enabled features meet their acceptance criteria.
- Disabled/optional features are not presented as active.
- Participant eligibility and admin access are reviewed.
- Event wallet, allocation cap, signer controls, and gas reserve are approved before distribution.
- Payment-reference flow is verified on Amoy before purchases are enabled.
- Privacy, moderation, monitoring, and rollback procedures are ready.

**Dependencies:** All launch-critical issues.

---

# Suggested parallel work split

| Workstream | Suggested issue set | Parallelization notes |
|---|---|---|
| Foundation/contracts | FB-01–03 | Do first; keep shared interfaces stable |
| Design/assets | FB-04–06 | Can run in parallel with foundation |
| Auth/profile | FB-07–08 | Frontend can use mock auth until backend is ready |
| Village UI | FB-09–11 | Map UI can use static manifest/fixtures |
| Cottage/inventory | FB-12–13 | Use fixed anchor manifest and mock inventory |
| Community | FB-14–16 | Diary, wishes, and moderation can be separate contributors |
| Gameplay | FB-17–20 | Activity UI can start from fixture catalogue |
| Wallet/distribution | FB-21–22 | Keep outside wallet-free core; allocation waits for organizer decisions |
| Market | FB-23–24 | Payment architecture decision is a hard gate |
| Observatory | FB-25–26 | Indexer can start with fixture blocks |
| Admin/optional | FB-27–29 | Admin shell can use mock APIs; optional features are non-critical |
| QA/launch | FB-30–36 | Write tests alongside modules; final gates happen at integration |

## Minimum contracts to agree on before parallel work

1. **Player identity:** stable player ID, private profile, public profile projection.
2. **Inventory:** stable item ID, ownership/grant operation, quantity, anchor compatibility.
3. **Cottage:** fixed anchor IDs and anchor-to-item assignment shape.
4. **Gameplay:** activity completion event, resource ledger entry, score event.
5. **Wallet:** verified wallet association and chain ID.
6. **Blockchain:** normalized transaction/receipt shape and confirmation state.
7. **Payments:** purchase quote and fulfillment state.
8. **Admin:** role names and audit event shape.

## Keep these decisions explicit

- Authentication provider and college-email eligibility policy.
- Database, hosting, and deployment platform.
- Wallet connector and wallet-binding/recovery policy.
- Whether the proposed `0.001 POL` per participant is approved, plus participant/funding cap.
- Event-wallet custody and signer infrastructure.
- RPC provider and fallback.
- Payment-reference architecture for native POL purchases.
- Catalogue, final prices, confirmation policy, event duration, data retention, and moderation policy.

**Recommended starting point:** Open FB-01 through FB-06 first. Once the shared contracts are agreed, open the remaining issues together and let contributors pick up independent workstreams using fixtures and mocks.
