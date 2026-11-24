# FROSTBOUND --- Modular Implementation Phases

**Development breakdown \| Derived from FROSTBOUND Implementation Plan
and Product Specification Rev 2.1**\
**Network:** Polygon Amoy testnet only\
**Approach:** Modular work packages with explicit boundaries,
dependencies, interfaces and completion criteria.

------------------------------------------------------------------------

## 1. How to use this plan

FROSTBOUND should be developed as a set of modules that can be
implemented, tested and reviewed separately. A module should expose a
stable interface and should not depend on the internal implementation
details of another module.

The phases below are **modular work packages**, not one large sequential
checklist. Some can be developed in parallel once their shared
interfaces are agreed.

### Rules for modular development

1.  Each phase owns a clearly defined feature area.
2.  Each phase must have its own branch, tests and acceptance criteria.
3.  Agree on shared types, API contracts and data ownership before
    parallel development.
4.  Use mock services or seeded data when a dependency is not ready.
5.  Integrate through documented APIs/events rather than directly
    accessing another module's internal state.
6.  Do not duplicate authoritative business logic in the frontend.
7.  Keep blockchain modules disabled behind feature flags until their
    security gates pass.
8.  The core village must remain usable without a wallet.

### Project-wide constraints

-   Fixed, pre-designed village. No building construction, terrain
    editing, road editing or free-form world placement.
-   Players decorate only predefined slots/anchors.
-   College email authentication and eligibility checks precede player
    access.
-   Wallet connection is optional for exploration and free activities.
-   Polygon Amoy only (`chainId: 80002`).
-   Player-controlled wallets; never collect seed phrases or private
    keys.
-   One-time event POL allocation after wallet ownership and eligibility
    verification.
-   Purchases are independently authorized by players and verified by
    the backend.
-   Private diary entries are private by default and never placed
    on-chain.
-   Paid actions award zero leaderboard points.
-   Backend owns claims, prices, inventory grants, scores, milestones
    and transaction verification.

------------------------------------------------------------------------

# 2. Phase overview

  -----------------------------------------------------------------------
  Phase             Module            Main output       Can develop
                                                        independently?
  ----------------- ----------------- ----------------- -----------------
  0                 Shared foundation Repo, CI, types,  Foundation for
                    & contracts       API conventions,  all
                                      config            

  1                 Design system &   UI kit, map       Yes, alongside
                    village assets    assets, hotspots, Phase 0
                                      anchors           

  2                 Authentication &  Verified college  Yes, after shared
                    player identity   login,            contracts
                                      eligibility,      
                                      player profile    

  3                 Village world &   Map, locations,   Yes, using mock
                    navigation        cottage shell,    player data
                                      navigation        

  4                 Inventory &       Items, resources, Depends on Phases
                    decoration        slot-based        1 and 3
                                      cottage           
                                      decoration        

  5                 Diary, wishes &   Private diary,    Yes, after
                    moderation basics wishes, reporting auth/data
                                                        contracts

  6                 Activities &      Quests,           Yes, after
                    progression       resources,        player-state
                                      scoring, tree,    contract
                                      milestones        

  7                 Wallet connection Wallet connector, Independent of
                    & verification    SIWE, wallet      purchases
                                      binding           

  8                 POL allocation    One-time          Depends on Phase
                    service           allocation queue  7
                                      and               
                                      reconciliation    

  9                 Market & purchase Catalogue,        Depends on Phase
                    system            quotes, player    7 and payment
                                      payments,         decision
                                      fulfillment       

  10                Blockchain        Chain indexer,    Can start with
                    indexer &         transaction feed  mock chain
                    Observatory       and detail        events;
                                                        production
                                                        depends on Phases
                                                        8/9

  11                Admin &           Admin console,    Can start with
                    operations        audit, support    mock data;
                                      workflows         integrate as
                                                        modules mature

  12                Optional social   Post Office,      After core
                    features          Secret Santa,     modules
                                      Kitchen, cottage  
                                      visits            

  13                Integration, QA & End-to-end        Final integration
                    launch            validation,       phase
                                      deployment and    
                                      operations        
  -----------------------------------------------------------------------

**Independence note:** "Independent" means the module can be built
against agreed contracts and mocks. It does not mean it can be launched
before its dependencies or security reviews are complete.

------------------------------------------------------------------------

# 3. Phase 0 --- Shared foundation and module contracts

**Purpose:** Establish the technical baseline so modules can be
developed separately without integration chaos.

### Tasks

-   Create monorepo and package manager workspace.
-   Set up React, Vite and TypeScript frontend.
-   Set up backend project/runtime.
-   Configure linting, formatting, type checking and test runner.
-   Configure CI for install, lint, typecheck, tests and build.
-   Set up local development environment and Firebase emulators if
    Firebase is selected.
-   Add shared domain types and validation schemas.
-   Define API versioning, error format and request IDs.
-   Define environment configuration and startup validation.
-   Add `.env.example`; never commit secrets.
-   Create feature-flag mechanism.
-   Create architecture decision record template.
-   Define module ownership and code review rules.

### Shared contracts to publish

-   `Player`
-   `PublicPlayer`
-   `PlayerState`
-   `InventoryItem`
-   `ResourceBalance`
-   `VillageLocation`
-   `DecorationAnchor`
-   `CatalogueItem`
-   `ActivityDefinition`
-   `ActivityEvent`
-   `WalletStatus`
-   `PurchaseQuote`
-   `ChainTransaction`
-   Standard API response and error types.

### Deliverables

-   Working repository.
-   Local frontend and backend startup.
-   CI pipeline.
-   Shared types/validation package.
-   Environment template.
-   Architecture and API conventions.

### Acceptance criteria

-   A clean checkout can install and run.
-   CI builds frontend and backend.
-   Shared types are imported by both frontend and backend.
-   No secrets are committed.
-   Each module can be developed in its own feature branch.

**Dependencies:** None.\
**Can run in parallel with:** Phase 1 design exploration.

------------------------------------------------------------------------

# 4. Phase 1 --- Design system and authored village assets

**Purpose:** Deliver the visual and spatial assets independently of
application logic.

### Tasks

-   Finalize cozy isometric winter art direction.
-   Define colour, typography, spacing, radius and elevation tokens.
-   Build reusable UI primitives and interaction states.
-   Design responsive header, navigation, cards, panels, dialogs and
    bottom sheets.
-   Produce fixed village map artwork.
-   Define map reference dimensions and scaling behavior.
-   Define location hotspot IDs and hit areas.
-   Define cottage decoration anchor IDs and anchor types.
-   Define allowed item categories for each anchor.
-   Define map layers and z-order.
-   Produce curated village milestone visual states.
-   Prepare asset naming and versioning rules.
-   Provide text descriptions/alt text for meaningful visual assets.

### Deliverables

-   Design token package.
-   Reusable UI kit.
-   Fixed village map asset(s).
-   Location hotspot manifest.
-   Decoration anchor manifest.
-   Cottage and decoration assets.
-   Milestone visual-state assets.
-   Asset usage documentation.

### Acceptance criteria

-   Map geometry is fixed and authored.
-   Every location has a stable ID.
-   Every decoration anchor has a stable ID and allowed item types.
-   No asset or interaction implies free-form building or terrain
    editing.
-   Assets scale on desktop, tablet and mobile.
-   Essential locations can be represented in a non-map HTML navigation
    list.

**Dependencies:** Phase 0 contracts for asset manifests.\
**Can run in parallel with:** Phases 2 and 5.

------------------------------------------------------------------------

# 5. Phase 2 --- Authentication and player identity

**Purpose:** Implement college identity, eligibility and player account
lifecycle without requiring a wallet.

### Tasks

-   Implement college email sign-in and email verification.
-   Normalize email consistently.
-   Implement explicit participant allowlist.
-   Implement server-side eligibility checks.
-   Avoid exposing allowlist contents.
-   Create immutable player ID.
-   Create player profile and default avatar.
-   Implement display-name validation.
-   Implement idempotent player creation.
-   Implement onboarding completion state.
-   Implement session restoration and sign-out.
-   Add basic account status and support handling.

### Module boundary

This module owns: - Authenticated identity. - Eligibility. - Player
ID. - Private profile. - Public profile projection.

It does not own: - Wallet claims. - Purchases. - Inventory grants. -
Scoring. - Diary content.

### APIs

-   `GET /v1/me`
-   `POST /v1/onboarding/complete`
-   `PATCH /v1/me/profile`
-   `GET /v1/players/:id/public`

### Deliverables

-   College email authentication.
-   Allowlist import/check.
-   Player creation service.
-   Profile screens and API.
-   Auth and eligibility tests.

### Acceptance criteria

-   Unverified email cannot enter the game.
-   Ineligible participant cannot create an active player.
-   Duplicate auth callbacks do not create duplicate players.
-   Player ID is stable.
-   Public profile contains no college email or private wallet
    association.
-   Player can enter the application without connecting a wallet.

**Dependencies:** Phase 0.\
**Can run in parallel with:** Phases 1 and 5.

------------------------------------------------------------------------

# 6. Phase 3 --- Village world and navigation

**Purpose:** Build the fixed village experience using mock player data
if authentication is not yet integrated.

### Tasks

-   Implement application shell and route layout.
-   Implement desktop navigation and mobile bottom navigation.
-   Render fixed map artwork.
-   Render hotspot overlays from the location manifest.
-   Implement location detail panels/bottom sheets.
-   Implement keyboard-accessible location list.
-   Implement map scaling and responsive behavior.
-   Implement ambient effects with reduced-motion support.
-   Implement home and My Cottage overview shell.
-   Implement Frosty guide entry point.
-   Add loading, empty and error states.

### Module boundary

This module owns: - Map rendering. - Location navigation. - Location
metadata presentation. - World visual state rendering.

It does not own: - Player eligibility. - Wallet state. - Inventory
authorization. - Purchase verification. - Milestone calculation.

The map receives a read-only village-state object from the backend or
mock provider.

### APIs / data contracts

-   `GET /v1/village/state`
-   `GET /v1/village/locations`
-   `VillageLocation`
-   `VillageVisualState`

### Deliverables

-   Village map.
-   Location panels.
-   Responsive navigation.
-   HTML location-list alternative.
-   Mock-data mode for development.

### Acceptance criteria

-   All core locations are navigable.
-   No essential feature is map-only.
-   The map remains fixed and authored.
-   Mobile users can access every location.
-   Keyboard and screen-reader alternatives work.

**Dependencies:** Phase 0 and Phase 1.\
**Can run in parallel with:** Phases 2, 5 and 7.

------------------------------------------------------------------------

# 7. Phase 4 --- Inventory and decoration

**Purpose:** Implement owned items, free resources and constrained
decoration placement.

### Tasks

-   Define inventory item categories.
-   Implement inventory read API.
-   Implement resource balance display.
-   Implement item ownership state.
-   Implement cottage preview.
-   Render predefined decoration anchors.
-   Implement item-to-anchor compatibility checks.
-   Implement place, replace and remove decoration actions.
-   Validate ownership and anchor constraints on backend.
-   Handle concurrent updates/version conflicts.
-   Keep map and cottage layout immutable.

### Module boundary

This module owns: - Inventory presentation. - Decoration
configuration. - Anchor compatibility. - Resource display.

It does not own: - POL balances. - Purchase verification. - Wallet
allocation. - Activity scoring.

New items enter inventory only through trusted backend grants (free
rewards or verified purchases).

### APIs

-   `GET /v1/inventory`
-   `GET /v1/cottage/me`
-   `PUT /v1/cottage/me/decorations`

### Deliverables

-   Inventory UI.
-   Cottage decoration UI.
-   Anchor validation service.
-   Inventory and decoration persistence.

### Acceptance criteria

-   Only owned items can be placed.
-   Only allowed item types fit an anchor.
-   A player cannot modify another player's cottage.
-   Arbitrary coordinates are rejected.
-   Players cannot create buildings, roads or map locations.
-   Decoration changes persist after refresh.

**Dependencies:** Phases 1, 2 and 3.\
**Can run in parallel with:** Phases 5 and 6 after the player-state
contract is stable.

------------------------------------------------------------------------

# 8. Phase 5 --- Diary, wishes and moderation basics

**Purpose:** Build user-generated content as an isolated
privacy-sensitive module.

### Tasks

-   Implement private diary CRUD.
-   Implement draft and saved-entry states.
-   Implement explicit publish action.
-   Store private diary entries separately from public posts.
-   Implement wish creation with private/public/anonymous-public
    visibility.
-   Store private wishes separately from public wishes.
-   Implement community feed.
-   Implement supportive reactions with abuse limits.
-   Implement report action.
-   Implement basic moderator queue and actions.
-   Implement content rate limits.
-   Document anonymity limitations.

### Module boundary

This module owns: - Diary entries. - Wishes. - Public post
projections. - Content reports and moderation state.

It does not own: - Player authentication internals. - Wallets. -
Scoring. - Purchases.

### APIs

-   `GET /v1/diary/private`
-   `POST /v1/diary/private`
-   `PATCH /v1/diary/private/:id`
-   `POST /v1/diary/publish`
-   `GET /v1/diary/community`
-   `POST /v1/wishes`
-   `GET /v1/wishes/community`
-   `POST /v1/content/:id/report`

### Deliverables

-   Diary UI and backend.
-   Wishing Well UI and backend.
-   Private/public data separation.
-   Report workflow.
-   Moderation queue baseline.

### Acceptance criteria

-   Diary is private by default.
-   Other participants cannot read private entries.
-   Public content is published only by explicit action.
-   Anonymous public posts do not expose player ID in public APIs.
-   Private diary content is not placed on-chain.
-   Reporting works and is auditable.
-   No points are awarded for diary length or public disclosure.

**Dependencies:** Phase 0 and Phase 2.\
**Can run in parallel with:** Phases 3, 4 and 6.

------------------------------------------------------------------------

# 9. Phase 6 --- Activities, resources and community progression

**Purpose:** Implement the free gameplay loop independently from
blockchain payments.

### Tasks

-   Define activity and quest catalogue.
-   Implement daily quest availability.
-   Implement activity start/progress/completion.
-   Validate completion on backend.
-   Implement free resource earning and spending.
-   Implement duplicate event prevention.
-   Implement daily and per-player caps.
-   Implement common Christmas Tree contributions.
-   Implement community milestone thresholds.
-   Implement curated visual state transitions.
-   Implement contribution scoring.
-   Implement leaderboard snapshots.
-   Implement achievements.
-   Add scoring explanation to UI.

### Module boundary

This module owns: - Activities. - Free resources. - Contribution
points. - Leaderboards. - Achievements. - Community milestone state.

It does not own: - Wallet transactions. - POL allocation. - Paid
purchase pricing. - Diary visibility.

### APIs

-   `GET /v1/activities`
-   `POST /v1/activities/:id/complete`
-   `GET /v1/quests/today`
-   `GET /v1/leaderboards`
-   `GET /v1/achievements/me`
-   `POST /v1/tree/contributions`

### Deliverables

-   Activity and quest engine.
-   Resource ledger.
-   Server-side scoring.
-   Common Tree contribution flow.
-   Leaderboard and achievements.
-   Milestone visual-state API.

### Acceptance criteria

-   Completion is validated by backend.
-   Duplicate completion cannot award twice.
-   Daily caps are enforced.
-   Paid actions award zero points.
-   Community milestones are not completed by paid purchases alone.
-   Leaderboard exposes no email or wallet address.
-   Milestones reveal only authored visual states.

**Dependencies:** Phase 0, Phase 2 and shared player-state contract;
Phase 3 for visual integration.\
**Can run in parallel with:** Phases 5, 7 and 11 (using mocks).

------------------------------------------------------------------------

# 10. Phase 7 --- Wallet connection and ownership verification

**Purpose:** Implement wallet connection as an optional capability,
independent from allocation and purchase flows.

### Tasks

-   Select wallet connector supporting desktop and mobile.
-   Implement connect/disconnect UI.
-   Detect Polygon Amoy.
-   Implement switch-network request.
-   Implement backend-issued SIWE nonce.
-   Implement SIWE message signing.
-   Verify domain, URI, chain, nonce, issued-at/expiry and signature.
-   Consume nonce atomically.
-   Bind wallet to player under one-wallet/one-player policy.
-   Implement wallet status UI.
-   Implement wallet change and recovery rules.
-   Add clear safety guidance.

### Module boundary

This module proves wallet ownership and stores the verified wallet
association. It does not send funds, create purchases or issue
allocations.

### APIs

-   `POST /v1/wallet/siwe/nonce`
-   `POST /v1/wallet/siwe/verify`
-   `GET /v1/wallet/status`

### Deliverables

-   Wallet connector.
-   Amoy network handling.
-   SIWE verification backend.
-   Wallet binding and recovery policy.
-   Wallet status UI.

### Acceptance criteria

-   Wrong-chain state is clearly handled.
-   Expired/replayed nonce is rejected.
-   Wrong domain or chain is rejected.
-   Wallet ownership is verified by backend.
-   No seed phrase/private key is requested.
-   Login signature is never treated as payment.
-   Free game remains usable when no wallet is connected.

**Dependencies:** Phase 0 and Phase 2.\
**Can run in parallel with:** Phases 3--6.

------------------------------------------------------------------------

# 11. Phase 8 --- One-time POL allocation

**Purpose:** Fund verified eligible wallets safely through an
independently operated backend module.

### Tasks

-   Confirm participant count and allowlist.
-   Confirm allocation amount (planning proposal: `0.001 POL` per
    eligible participant).
-   Confirm event wallet and global funding cap.
-   Configure protected event-wallet signer.
-   Implement durable claim intent.
-   Implement per-player claim lock/idempotency.
-   Implement queue and worker.
-   Serialize event-wallet nonce handling.
-   Broadcast native POL transfer.
-   Persist transaction hash.
-   Watch receipt and confirmation state.
-   Implement retry/reconciliation after worker interruption.
-   Implement admin pause, queue and retry controls.
-   Add funding and gas budget monitor.

### Module boundary

This module owns: - Claim eligibility orchestration. - Claim records. -
Event-wallet distribution operations. - Claim status.

It does not own: - Wallet signature verification (consumes Phase 7
result). - Purchase payments. - Inventory. - Leaderboard points.

### APIs

-   `POST /v1/wallet/claim`
-   `GET /v1/wallet/claim`
-   Admin distribution queue/reconcile endpoints.

### Deliverables

-   Claim service.
-   Durable distribution worker.
-   Protected signer integration.
-   Claim status UI.
-   Admin distribution operations.
-   Reconciliation script/runbook.

### Acceptance criteria

-   Only eligible verified wallets can claim.
-   One successful allocation per player.
-   Concurrent requests cannot create duplicate claims.
-   Worker restart cannot blindly resend.
-   Global cap and pause switch work.
-   Transaction hash and status are persisted.
-   Actual gas budget is measured, not guessed.
-   Allocation is not described as redeemable money.

**Dependencies:** Phases 2 and 7; Phase 0 queue/secret infrastructure.\
**Can run in parallel with:** Phase 6 and early Phase 10 indexer
development.

------------------------------------------------------------------------

# 12. Phase 9 --- Market and purchase fulfillment

**Purpose:** Implement optional paid items as a separate module from the
free game loop.

### Tasks

-   Finalize item catalogue and prices.
-   Implement canonical integer-wei pricing.
-   Implement Play Money display rule (`1 Play Money = 0.005 POL`).
-   Implement server-issued purchase quote.
-   Bind quote to player, verified wallet, item, amount, recipient,
    chain and expiry.
-   Decide payment-reference architecture.
-   Implement purchase review UI.
-   Implement wallet transaction request.
-   Implement chain watcher verification.
-   Validate sender, recipient, exact amount, chain, receipt and
    reference.
-   Implement idempotent fulfillment.
-   Grant item to inventory only after backend verification.
-   Implement expired, reverted, pending, unmatched and manual-review
    states.
-   Implement admin reconciliation.

### Critical precondition

**Do not enable real purchases until the payment-reference strategy is
decided and tested.** Native POL transfers do not provide arbitrary
application metadata. Do not rely on approximate timestamp/amount
matching alone.

### Module boundary

This module owns: - Catalogue. - Quotes. - Purchase state. - Payment
verification. - Fulfillment request.

It does not own: - Wallet connection/SIWE internals. - Event-wallet
allocation. - Activity scoring. - General inventory UI.

### APIs

-   `GET /v1/catalogue`
-   `POST /v1/purchase-quotes`
-   `GET /v1/purchase-quotes/:id`
-   `POST /v1/purchases/submit-hash` (hash is a hint, not proof)
-   `GET /v1/purchases`
-   `GET /v1/purchases/:id`

### Deliverables

-   Market UI.
-   Purchase quote service.
-   Payment-reference implementation.
-   Backend verifier.
-   Idempotent fulfillment worker.
-   Admin unmatched-payment workflow.

### Acceptance criteria

-   Price and recipient come from backend.
-   Player authorizes payment in their own wallet.
-   Browser callback alone never fulfills an item.
-   Wrong sender/recipient/amount/chain is rejected.
-   Reused quote/reference/hash cannot grant twice.
-   Browser closure does not prevent watcher verification.
-   Paid purchase awards zero points.
-   Gas is shown separately from item price.

**Dependencies:** Phases 2 and 7; Phase 4 inventory grant interface;
payment-reference decision.\
**Can run in parallel with:** Phase 10 indexer infrastructure and Phase
11 admin shell.

------------------------------------------------------------------------

# 13. Phase 10 --- Blockchain indexer and Transaction Observatory

**Purpose:** Make chain activity independently observable and
understandable.

### Tasks

-   Choose primary and fallback Amoy RPC.
-   Implement block polling/subscription strategy.
-   Implement durable block checkpoint.
-   Fetch relevant transactions and receipts.
-   Normalize transaction fields.
-   Calculate gas fee from gas used and effective gas price.
-   Index allocation transactions.
-   Index purchase transactions/events.
-   Associate transactions with claim/purchase records.
-   Implement missed-block backfill.
-   Handle confirmation and reorganization policy.
-   Implement event feed and My Transactions projections.
-   Implement transaction detail UI and explorer links.
-   Add indexer lag/RPC monitoring.

### Module boundary

This module owns: - Chain data ingestion. - Transaction normalization. -
Chain checkpoints. - Observatory read models.

It does not own: - Deciding a player is eligible. - Issuing
allocations. - Setting item prices. - Granting inventory. - Scoring
players.

It provides verified chain observations to the allocation and purchase
modules; those modules own their business state transitions.

### APIs

-   `GET /v1/observatory/feed`
-   `GET /v1/observatory/me`
-   `GET /v1/observatory/transactions/:hash`

### Deliverables

-   Chain indexer.
-   Normalized transaction store.
-   Event Feed.
-   My Transactions.
-   Transaction Detail.
-   Explorer links.
-   Backfill/reconciliation command.

### Acceptance criteria

-   Indexer can recover after downtime.
-   Checkpoint advances only after durable processing.
-   Gas breakdown is calculated from chain data.
-   Public feed excludes private identity/content.
-   Transaction status and game fulfillment status are distinct.
-   No transaction is treated as fulfilled solely because the frontend
    reports a hash.

**Dependencies:** Phase 0 and chain configuration; production
integration with Phases 8 and 9.\
**Can run in parallel with:** Phases 6, 8, 9 and 11 using fixtures/mock
chain events.

------------------------------------------------------------------------

# 14. Phase 11 --- Admin, moderation and event operations

**Purpose:** Provide safe operator workflows without direct database
edits or ad-hoc wallet handling.

### Tasks

-   Implement admin role and permission model.
-   Implement overview dashboard.
-   Implement participant search and eligibility administration.
-   Implement distribution queue view.
-   Implement claim reconciliation controls.
-   Implement purchase unmatched/reconciliation view.
-   Implement content moderation queue.
-   Implement report and block administration.
-   Implement data export/deletion request management.
-   Implement event/economy configuration.
-   Implement audit log viewer.
-   Add reason fields and confirmation for sensitive actions.
-   Add operational metrics and alerts.

### Module boundary

Admin UI is an operator client. It must call the owning backend module;
it must not directly mutate internal collections or bypass module
validation.

### Deliverables

-   Admin dashboard.
-   Participant management.
-   Distribution operations UI.
-   Purchase reconciliation UI.
-   Moderation console.
-   Audit log.
-   Operations runbooks.

### Acceptance criteria

-   Normal players cannot access admin endpoints.
-   Admin actions are role-restricted and audited.
-   Sensitive operations require explicit confirmation and reason.
-   No arbitrary wallet transfer endpoint exists.
-   Operators can pause distribution and reconcile failures.
-   Moderators do not gain routine access to private diary entries.

**Dependencies:** Phase 0 and Phase 2; feature-specific integrations
with Phases 5, 8, 9 and 10.\
**Can run in parallel with:** Most phases using mocked module data.

------------------------------------------------------------------------

# 15. Phase 12 --- Optional social modules

Implement each as a separately feature-flagged module. Do not bundle all
optional features into the first release.

## 12A. Christmas Post Office

-   Greetings and virtual gifts.
-   Inbox and sent items.
-   Delivery status.
-   Block/report.
-   Privacy-safe recipient display.

## 12B. Secret Santa

-   Explicit opt-in.
-   Matching and odd-participant handling.
-   Opt-out deadline.
-   Private recipient assignment.
-   Gift selection and delivery.
-   Organizer intervention.
-   No recipient/player identity on-chain.

## 12C. Christmas Kitchen

-   Recipe catalogue.
-   Free ingredient contributions.
-   Contribution progress.
-   Shared visual reward.
-   No POL requirement for ordinary ingredients.

## 12D. Cottage visiting

-   Public cottage view only.
-   Respect visibility settings.
-   Hide private inventory/profile fields.
-   Block/report controls.

### Acceptance criteria for every optional module

-   Can be disabled without breaking core game.
-   Has clear opt-in and privacy copy.
-   Has abuse/report/block controls where participants interact.
-   Does not reveal private identity data.
-   Paid actions award zero leaderboard points.
-   Has its own tests and feature flag.

**Dependencies:** Phases 2, 3 and relevant inventory/content modules.\
**Can run in parallel:** Each optional module can be developed
separately after shared contracts are stable.

------------------------------------------------------------------------

# 16. Phase 13 --- Integration, quality assurance and launch

**Purpose:** Integrate the independently developed modules and validate
complete player and operator journeys.

### Integration sequence

1.  Foundation + authentication.
2.  Authentication + village.
3.  Village + inventory/decorations.
4.  Authentication + diary/wishes.
5.  Player state + activities/progression.
6.  Wallet verification + allocation.
7.  Wallet verification + purchase quotes.
8.  Purchases + inventory fulfillment.
9.  Chain indexer + allocation/purchase state.
10. Admin + all operational modules.
11. Optional modules.
12. Full responsive/accessibility review.

### End-to-end scenarios

-   New participant signs in and explores without a wallet.
-   Participant completes a free quest and earns resources.
-   Participant saves a private diary entry; another participant cannot
    read it.
-   Participant publishes a wish with selected visibility.
-   Participant decorates only an allowed cottage anchor.
-   Participant connects wallet and signs SIWE.
-   Eligible participant claims exactly one allocation.
-   Duplicate claim requests do not create another transfer.
-   Participant requests a purchase quote and sees amount/recipient/gas.
-   Participant rejects wallet transaction; no item is granted.
-   Valid purchase is verified and fulfilled once.
-   Browser closes after transaction submission; watcher still detects
    it.
-   Invalid/wrong-chain/wrong-amount payment is not fulfilled.
-   Transaction appears in Observatory.
-   Paid action does not change leaderboard score.
-   Admin pauses distribution and reconciles an unmatched payment.
-   Mobile wallet handoff returns to the correct purchase state.

### Security tests

-   Replayed/expired SIWE nonce.
-   Wrong domain/chain.
-   Wallet linked to another account.
-   Duplicate claim requests in parallel.
-   Worker crash before/after broadcast.
-   Signer nonce collision.
-   Fake transaction hash from client.
-   Wrong sender, recipient, amount or chain.
-   Failed/reverted transaction.
-   Duplicate fulfillment.
-   Expired quote/reused reference.
-   RPC downtime and missed-block reconciliation.
-   Unauthorized private diary read.
-   Private email/wallet data exposed through public API.
-   Client-side score manipulation.
-   Unauthorized admin endpoint.
-   Anonymous content leaking player ID.
-   Paid ornament attempting to award points.

### Launch gates

-   All enabled features pass acceptance criteria.
-   Disabled features are not exposed as broken UI.
-   Allowlist and admin accounts are reviewed.
-   Event wallet and funding cap are approved.
-   Distribution pause switch is tested.
-   Payment-reference mechanism is reviewed.
-   RPC fallback and indexer backfill are tested.
-   Privacy and moderation policies are published.
-   Monitoring and incident runbooks are ready.
-   Mobile and accessibility tests pass.

------------------------------------------------------------------------

# 17. Parallel development map

The following work can proceed in parallel after Phase 0 establishes
shared contracts:

  Team / contributor   Module                          Mock dependency
  -------------------- ------------------------------- ------------------------------
  Frontend A           Design system and map           Static map assets / manifest
  Backend A            Authentication and player       Auth emulator
  Frontend B           Diary and wishes UI             Mock player/API
  Backend B            Diary and wishes service        Auth contract
  Frontend C           Activities and leaderboard UI   Mock activity API
  Backend C            Activity/scoring engine         Seeded player state
  Blockchain A         Wallet connector and SIWE       Amoy test wallet
  Blockchain B         Indexer and Observatory         Fixture transactions
  Ops/Admin            Admin console shell             Mock module endpoints

Do not parallelize two contributors editing the same authoritative data
model without an agreed schema owner.

------------------------------------------------------------------------

# 18. Suggested milestone releases

  -----------------------------------------------------------------------
  Milestone               Included phases         What can be
                                                  demonstrated
  ----------------------- ----------------------- -----------------------
  M0 --- Engineering      0                       App and API boot, CI
  skeleton                                        passes

  M1 --- Visual village   1, 3                    Explore fixed village
  prototype                                       with mock data

  M2 --- Playable         2, 3, 4, 5, 6           Login, cottage, free
  wallet-free core                                activities, persistence

  M3 --- Verified wallet  7                       Connect wallet and
                                                  prove ownership

  M4 --- Starter POL      8                       One-time safe
                                                  allocation

  M5 --- Test purchases   9                       Quote,
                                                  player-authorized
                                                  payment, verified
                                                  fulfillment

  M6 --- Transparent      10                      Observatory and
  chain layer                                     transaction details

  M7 --- Organizer-ready  11                      Admin, moderation and
                                                  reconciliation

  M8 --- Event-ready      12, 13                  Optional modules, QA
                                                  and launch rehearsal
  -----------------------------------------------------------------------

------------------------------------------------------------------------

# 19. Definition of modular completion

A module is complete only when all of the following are true:

-   Its responsibilities and non-responsibilities are documented.
-   Its data schema and API contract are documented.
-   It can run with a mock for unavailable dependencies.
-   It has unit and integration tests.
-   It enforces backend authority for sensitive state.
-   It has loading, empty, success and error UI states where applicable.
-   It logs operationally useful events without leaking secrets/private
    content.
-   It has an acceptance checklist signed off.
-   It can be disabled or isolated without corrupting unrelated modules.

------------------------------------------------------------------------

# 20. Recommended first steps

Start with these tasks rather than implementing every feature at once:

1.  Complete Phase 0: repository, CI, shared types and API contracts.
2.  Begin Phase 1: map artwork, hotspot manifest and decoration anchor
    manifest.
3.  Begin Phase 2: college email authentication, allowlist and player
    identity.
4.  Build Phase 3 against mock player data while Phase 2 is underway.
5.  Add Phases 4--6 to complete the wallet-free game.
6.  Only then integrate Phases 7--10 for blockchain functionality.

**First usable product milestone:**\
`College Email Login → Player Identity → My Cottage → Village Map → Free Activity → Saved Progress → Return Session`

This milestone proves the core FROSTBOUND experience before adding
wallet and transaction complexity.

------------------------------------------------------------------------

## Final principle

Each module should be independently buildable and testable, but the
finished product must feel like one coherent Christmas village. Keep the
free world complete, keep blockchain optional, and integrate modules
through stable contracts.

**A Little World. A Thousand Little Moments. One Christmas.**
