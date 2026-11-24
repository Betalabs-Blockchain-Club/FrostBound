# FROSTBOUND --- Complete Implementation Plan

**Implementation guide \| Based on Product Specification Rev 2.1 (20
November 2026)**\
**Product:** A Little World. A Thousand Little Moments. One Christmas.\
**Network:** Polygon Amoy testnet only\
**Status:** Engineering implementation plan --- decisions requiring
organizer confirmation are marked **OPEN**.

------------------------------------------------------------------------

## 0. Purpose and source of truth

This document translates the FROSTBOUND Product, Technical & UI/UX
Specification Rev 2.1 into an actionable engineering plan: repository
structure, system boundaries, data model, APIs, implementation sequence,
security controls, testing, deployment, and launch operations.

Rev 2.1 remains the product source of truth. This implementation plan
does not change the product into a town builder or a crypto-first
application.

### Non-negotiable product constraints

1.  FROSTBOUND is a browser-based collaborative Christmas experience in
    a fixed, pre-designed winter village.
2.  The village map, roads, building footprints, terrain, landmarks and
    camera composition are authored by the team.
3.  Players may decorate only predefined slots/anchors. They cannot
    construct buildings, reshape terrain, move roads or freely
    reposition world props.
4.  College email authentication comes first. Players can explore and
    use free activities before connecting a wallet.
5.  Polygon Amoy is the only blockchain network in scope. Testnet POL
    has no intended real-world monetary value.
6.  Players control their own wallets and independently authorize
    purchases. The application never collects seed phrases or private
    keys.
7.  The event wallet funds one eligible starter allocation and receives
    purchase payments. It does not sign or approve each player's
    purchase.
8.  The backend, not the browser, verifies claims, purchases,
    fulfillment, scoring and community progression.
9.  Paid purchases never grant leaderboard points.
10. Diary entries are private by default. Private and public content
    must be stored separately.
11. Normal game items are off-chain state. NFTs are not required.
12. The Transaction Observatory explains and exposes chain activity
    without overwhelming the village experience.

### How to use this plan

-   Implement workstreams in order. Do not start purchases before wallet
    verification and transaction indexing work.
-   Treat every **OPEN** item as a configuration or product decision,
    not as permission to guess.
-   Complete the exit criteria of a workstream before moving to
    dependent work.
-   Keep secrets, private player data and authoritative state on the
    server.
-   Record decisions in `docs/decisions/` so implementation choices do
    not silently diverge from the specification.

------------------------------------------------------------------------

# 1. Product scope and release boundaries

## 1.1 Release 1 --- Core FROSTBOUND

The first usable release should include:

-   Landing page and college email authentication.
-   Email verification and participant eligibility checks.
-   Player ID, display name and avatar.
-   Explore-first onboarding and Frosty walkthrough.
-   Fixed village map with interactive location hotspots.
-   My Cottage and predefined decoration slots.
-   Location panels and HTML navigation alternatives.
-   Free activities and daily quests.
-   Christmas Diary with private-by-default storage.
-   Wishing Well with public, anonymous-public and private visibility.
-   Player inventory and free resources.
-   Common Christmas Tree with validated contributions.
-   Community milestone visual states.
-   Profile, privacy settings and account controls.
-   Basic organizer dashboard, role checks and audit trail.
-   Responsive desktop and mobile layouts.

**Release 1 exit:** A verified participant can enter, explore, complete
free activities, decorate permitted slots, save progress, and return
later without connecting a wallet.

## 1.2 Release 2 --- Wallet and POL distribution

-   Desktop and mobile wallet connection.
-   Polygon Amoy network detection and switch flow.
-   SIWE-compatible wallet ownership verification.
-   Explicit participant allowlist.
-   One-time POL allocation.
-   Durable claim records and transaction queue.
-   Protected event-wallet signer.
-   Admin distribution queue, retry and reconciliation views.
-   Wallet status and balance display.

**Release 2 exit:** An eligible participant receives no more than one
allocation, including under duplicate requests, concurrent requests,
worker restarts and RPC outages.

## 1.3 Release 3 --- Purchases and economy

-   Server-owned item catalogue.
-   Play Money price display and fixed conversion convention.
-   Purchase quote issuance and expiry.
-   Player-signed direct POL payment to the designated event wallet.
-   Backend transaction watcher and verification.
-   Idempotent item fulfillment.
-   Purchase history and clear pending/failed states.
-   Unmatched payment reconciliation.

**Release 3 exit:** A player can independently purchase an item. A
browser callback or client-submitted transaction hash alone can never
grant an item.

## 1.4 Release 4 --- Transaction Observatory

-   Event-wide transaction feed.
-   My Transactions.
-   Transaction detail and timeline.
-   Gas/value breakdown.
-   Amoy explorer links.
-   RPC fallback and missed-block reconciliation.
-   Admin transaction reconciliation.

**Release 4 exit:** A player can understand a real transaction's amount,
gas, status, purpose and game-fulfillment state.

## 1.5 Release 5 --- Community progression and operations

-   Contribution scoring and server-side caps.
-   Leaderboards and achievements.
-   More milestone states and event configuration.
-   Reports, blocks and moderation queue.
-   Privacy export/deletion request workflow.
-   Operational metrics, alerts and support procedures.

## 1.6 Optional post-core features

Do not make these prerequisites for launch:

-   Secret Santa.
-   Christmas Post Office gifting.
-   Christmas Kitchen collaborative recipes.
-   Cottage visiting.
-   Frozen Lake mini-game.
-   Additional ambient animation and seasonal mini-games.
-   Final Christmas celebration / memory-book presentation.

Enable an optional feature only after its privacy, moderation, abuse,
scoring and support requirements are implemented.

------------------------------------------------------------------------

# 2. Technical architecture

## 2.1 Recommended system layout

``` text
Browser (React + Vite)
  ├── Auth and player experience
  ├── Village map renderer
  ├── Activities, diary, wishes, inventory
  ├── Wallet connection and SIWE signing
  ├── Purchase review and wallet transaction request
  └── Transaction Observatory
          │ HTTPS / authenticated API
          ▼
Application Backend
  ├── Authentication and eligibility
  ├── Player/profile service
  ├── Village and decoration service
  ├── Activities and scoring service
  ├── Diary / wishes / moderation service
  ├── Wallet verification service
  ├── POL distribution service
  ├── Purchase quote and fulfillment service
  ├── Blockchain indexer / watcher
  ├── Transaction Observatory API
  └── Admin and audit service
          │
          ├── Firestore (authoritative application state)
          ├── Durable task/queue mechanism
          ├── Secret manager / protected signer
          ├── Primary Polygon Amoy RPC
          ├── Fallback Polygon Amoy RPC
          └── Monitoring, logs and error reporting

Polygon Amoy
  ├── Player wallet → event wallet (purchase payment)
  └── Event wallet → eligible player wallet (starter allocation)
```

## 2.2 Technology choices

The product specification identifies React + Vite + Tailwind,
Firebase/Firestore-style persistence, backend functions/API, and Polygon
Amoy. The exact deployment provider and backend runtime remain an
implementation decision.

Recommended baseline:

  -----------------------------------------------------------------------
  Layer                               Implementation
  ----------------------------------- -----------------------------------
  Frontend                            React, Vite, TypeScript

  Styling                             Tailwind CSS and shared design
                                      tokens

  Routing                             React Router

  Server state                        TanStack Query or equivalent

  Forms / validation                  React Hook Form + Zod or equivalent

  Map                                 Authored map artwork with
                                      hotspot/anchor overlay; renderer
                                      selected after asset prototype

  Authentication                      Firebase Authentication with
                                      college email verification, or
                                      equivalent verified-email provider

  Database                            Firestore

  Backend                             TypeScript server/API or Firebase
                                      Cloud Functions

  Background work                     Durable queue/tasks; never rely on
                                      browser lifetime

  Wallet connection                   WalletConnect-compatible connector
                                      and injected-wallet support

  Wallet verification                 SIWE-compatible nonce/signature
                                      verification

  Chain access                        Ethers.js or viem; choose one and
                                      standardize

  Blockchain network                  Polygon Amoy, chain ID `80002`

  Monitoring                          Structured server logs, error
                                      tracking, uptime and queue alerts

  Hosting                             Static frontend hosting + managed
                                      backend; finalize after load and
                                      RPC testing
  -----------------------------------------------------------------------

Do not mix multiple wallet libraries or multiple chain libraries without
a concrete requirement. Pin versions and commit the lockfile.

## 2.3 Frontend/backend authority boundary

The browser may: - Render the map and UI. - Request application
actions. - Sign a SIWE challenge. - Ask the connected wallet to send a
purchase transaction. - Display balances and transaction status. -
Submit user-authored content according to visibility settings.

The browser must not: - Decide participant eligibility. - Write its own
POL claim status. - Send POL from the event wallet. - Set purchase price
or recipient. - Mark a purchase as paid or fulfilled. - Set its own
contribution score. - Change leaderboard rank. - Bypass decoration slot
rules. - Read private content belonging to another player. - Assign
itself admin/moderator permissions.

The backend is authoritative for eligibility, wallet association,
claims, quotes, transaction verification, fulfillment, scoring,
inventory, community state and moderation.

## 2.4 Environment separation

Maintain distinct environments:

-   `local`: emulator/test wallets and local development data.
-   `staging`: staging Firebase/project, staging event wallet, Amoy
    testnet.
-   `production`: production Firebase/project, production event wallet,
    Amoy testnet.

Production still uses Amoy for this event. Never accidentally configure
Polygon mainnet.

Each environment must have: - Separate database/project. - Separate
wallet signer and funding cap. - Separate RPC credentials where
applicable. - Separate allowed frontend origins. - Separate admin
identities. - Explicit `chainId` validation.

------------------------------------------------------------------------

# 3. Repository and code organization

A monorepo is recommended so frontend, backend, shared types, tests and
deployment configuration evolve together.

``` text
frostbound/
├── apps/
│   ├── web/
│   │   ├── public/
│   │   │   ├── assets/
│   │   │   │   ├── village/
│   │   │   │   ├── cottages/
│   │   │   │   ├── decorations/
│   │   │   │   ├── characters/
│   │   │   │   └── icons/
│   │   │   └── favicon/
│   │   └── src/
│   │       ├── app/
│   │       ├── routes/
│   │       ├── components/
│   │       ├── features/
│   │       │   ├── auth/
│   │       │   ├── onboarding/
│   │       │   ├── village/
│   │       │   ├── cottage/
│   │       │   ├── market/
│   │       │   ├── inventory/
│   │       │   ├── wallet/
│   │       │   ├── diary/
│   │       │   ├── wishes/
│   │       │   ├── activities/
│   │       │   ├── tree/
│   │       │   ├── leaderboard/
│   │       │   ├── observatory/
│   │       │   ├── profile/
│   │       │   └── admin/
│   │       ├── hooks/
│   │       ├── lib/
│   │       ├── styles/
│   │       └── types/
│   └── api/
│       └── src/
│           ├── modules/
│           │   ├── auth/
│           │   ├── players/
│           │   ├── eligibility/
│           │   ├── village/
│           │   ├── decorations/
│           │   ├── activities/
│           │   ├── diary/
│           │   ├── wishes/
│           │   ├── wallet/
│           │   ├── distribution/
│           │   ├── catalogue/
│           │   ├── purchases/
│           │   ├── chain-indexer/
│           │   ├── observatory/
│           │   ├── moderation/
│           │   ├── admin/
│           │   └── audit/
│           ├── jobs/
│           ├── middleware/
│           ├── config/
│           └── main.ts
├── packages/
│   ├── shared-types/
│   ├── validation/
│   ├── game-config/
│   └── chain-config/
├── functions/                 # Only if Firebase Functions are selected
├── firestore/
│   ├── firestore.rules
│   ├── firestore.indexes.json
│   └── emulator-seed/
├── contracts/                 # Only if a contract is selected for payment references
├── scripts/
│   ├── seed-catalogue/
│   ├── seed-allowlist/
│   ├── reconcile-chain/
│   └── admin/
├── docs/
│   ├── decisions/
│   ├── api/
│   ├── architecture/
│   ├── operations/
│   └── testing/
├── .env.example
├── package.json
├── pnpm-workspace.yaml
└── README.md
```

### Organization rules

-   Keep each feature's UI, hooks, API client and types together.
-   Keep shared domain types outside UI components.
-   Put all game balance values in versioned configuration, not
    scattered constants.
-   Put chain ID, token decimals, RPC selection and event wallet
    configuration in one chain-config module.
-   Keep secrets out of source control and frontend environment
    variables.
-   Never expose private server environment variables through Vite's
    `VITE_` prefix.
-   Add an architecture decision record for the payment-reference
    strategy, signer strategy, hosting and queue provider.

------------------------------------------------------------------------

# 4. Configuration and environment variables

Create `.env.example` with placeholders only.

``` dotenv
# Frontend
VITE_API_BASE_URL=
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_CHAIN_ID=80002

# Backend
NODE_ENV=
APP_ORIGIN=
API_BASE_URL=
FIREBASE_PROJECT_ID=
FIREBASE_SERVICE_ACCOUNT_SECRET_REF=

# Polygon Amoy
POLYGON_AMOY_CHAIN_ID=80002
POLYGON_AMOY_RPC_PRIMARY_SECRET_REF=
POLYGON_AMOY_RPC_FALLBACK_SECRET_REF=
POLYGON_AMOY_EXPLORER_BASE_URL=https://amoy.polygonscan.com

# Event wallet — secret material must be stored in a secret manager
EVENT_WALLET_ADDRESS=
EVENT_WALLET_SIGNER_SECRET_REF=
EVENT_WALLET_DISTRIBUTION_PAUSE=false
EVENT_WALLET_GLOBAL_ALLOCATION_CAP_WEI=

# Product configuration
STARTER_ALLOCATION_WEI=
PLAY_MONEY_POL_RATE_WEI=
DAILY_RESET_TIMEZONE=Asia/Kolkata
PARTICIPANT_ALLOWLIST_MODE=true

# Operational controls
DISTRIBUTION_WORKER_ENABLED=false
CHAIN_INDEXER_ENABLED=false
PURCHASES_ENABLED=false
ADMIN_BOOTSTRAP_SUBJECTS=
```

Rules: - The public event wallet address may be exposed; its private key
must never be. - Store signer credentials in a managed secret store or
protected signing service. - Do not use a local `.env` file as
production secret storage. - Validate all required configuration at
process startup and fail closed. - `STARTER_ALLOCATION_WEI` is an
integer string, not a floating-point POL amount. -
`PLAY_MONEY_POL_RATE_WEI` must represent the fixed `0.005 POL` per Play
Money unit rule from Rev 2.1. - The proposed starter allocation
discussed during planning is **0.001 POL per eligible participant**. It
is a proposed event setting, not yet a finalized value in Rev 2.1.
Convert it to wei exactly and obtain organizer approval before enabling
the distribution worker. - A target such as `0.000001 POL` transaction
cost must never be hard-coded as a guaranteed fee. Actual gas depends on
gas used and network gas price. Display live estimates and measure
actual Amoy transactions.

------------------------------------------------------------------------

# 5. Data model and Firestore structure

Use separate private and public documents. Do not put private fields in
a public document and rely on frontend hiding.

## 5.1 Collections

### `privatePlayers/{playerId}`

-   `collegeEmail`
-   `authUid`
-   `displayName`
-   `avatarId`
-   `walletAddress`
-   `walletVerifiedAt`
-   `eligibilityStatus`
-   `accountStatus`
-   `privacySettings`
-   `createdAt`
-   `lastSeenAt`

Restricted to the player and trusted backend/admin operations.
Wallet/email fields must never be part of public player queries.

### `publicPlayers/{playerId}`

-   `displayNameOrAlias`
-   `avatarId`
-   `publicAchievements`
-   `publicContributionSummary`
-   `publicVisibility`
-   `updatedAt`

No email or wallet association.

### `playerState/{playerId}`

-   `resources`: `decorativeSupplies`, `snowflakes`, `bells`,
    `giftTokens`, `ingredients`, `lanterns`
-   `ownedItems`
-   `cottageConfiguration`
-   `contributionPoints`
-   `achievementIds`
-   `updatedAt`
-   `version`

All authoritative changes go through backend transactions.

### `participantAllowlist/{normalizedEmailHash}`

-   `eligibilityStatus`
-   `registrationReference`
-   `maxAccounts` or equivalent policy
-   `createdAt`
-   `createdBy`
-   `notes` (restricted)

Avoid public enumeration of this collection. Normalize email
consistently. Prefer a controlled import/admin workflow over domain-only
eligibility.

### `walletClaims/{playerId}`

-   `walletAddress`
-   `allocationAmountWei`
-   `chainId`
-   `status`
-   `operationId`
-   `transactionHash`
-   `nonce`
-   `createdAt`
-   `submittedAt`
-   `confirmedAt`
-   `failureReason`

Only backend and authorized admin roles may read/write this collection.

### `purchaseQuotes/{quoteId}`

-   `playerId`
-   `walletAddress`
-   `itemId`
-   `priceWei`
-   `recipientAddress`
-   `chainId`
-   `purchaseReference`
-   `expiresAt`
-   `status`
-   `createdAt`

### `purchases/{purchaseId}`

-   `playerId`
-   `walletAddress`
-   `itemId`
-   `priceWei`
-   `networkId`
-   `transactionHash`
-   `purchaseReference`
-   `status`
-   `blockNumber`
-   `gasUsed`
-   `gasPrice`
-   `gasFeeWei`
-   `createdAt`
-   `verifiedAt`
-   `fulfilledAt`

### `chainTransactions/{transactionHash}`

-   `chainId`
-   `from`
-   `to`
-   `valueWei`
-   `gasUsed`
-   `effectiveGasPrice`
-   `gasFeeWei`
-   `blockNumber`
-   `blockTimestamp`
-   `receiptStatus`
-   `confirmationState`
-   `relatedPurchaseReference`
-   `verificationState`
-   `firstSeenAt`
-   `lastCheckedAt`

Public Observatory endpoints must return a filtered projection, not the
raw document.

### `privateDiaryEntries/{entryId}` and `publicDiaryPosts/{postId}`

Private entries contain `playerId`, `content`, timestamps. Public posts
contain only approved public display fields, `content`, `publishedAt`,
`moderationStatus` and consent reference. Publishing creates a public
projection; it does not make the private collection public.

### `privateWishes/{wishId}` and `publicWishes/{wishId}`

Use separate storage by visibility. A public wish must not be
implemented as a private document with a client-side visibility flag
alone.

### `activityEvents/{eventId}`

-   `playerId`
-   `activityType`
-   `validatedReference`
-   `pointsAwarded`
-   `createdAt`
-   `capBucket`
-   `validationStatus`

Use uniqueness constraints/transactional checks to prevent duplicate
activity awards.

### `leaderboardSnapshots/{snapshotId}`

-   `category`
-   `period`
-   `rankedPlayerAliases`
-   `points`
-   `generatedAt`

### `contentReports/{reportId}`

-   `reporterId`
-   `targetType`
-   `targetId`
-   `reason`
-   `status`
-   `moderatorAction`
-   timestamps

### `adminAuditLogs/{logId}`

-   `operatorId`
-   `action`
-   `target`
-   `reason`
-   `timestamp`
-   safe `before` / `after` metadata

Never log secrets or unnecessary private content.

## 5.2 Data invariants

-   `playerId` is generated by the backend and is immutable.
-   One verified wallet is associated with one player unless a
    documented recovery procedure is approved.
-   A player has at most one successful starter allocation.
-   A quote can be fulfilled at most once.
-   A transaction hash can fulfill at most one purchase.
-   Inventory is changed only by backend-authorized operations.
-   Score changes are generated only from validated activity events.
-   Public player documents contain no email or private wallet link.
-   Diary/wish visibility is enforced by storage and API boundaries.
-   All money-like amounts are integer wei strings. Never use JavaScript
    floating point for POL arithmetic.

## 5.3 Firestore security rules

Start with default deny. Then grant only required access.

-   Players can read/update a small allowlisted set of their own
    non-authoritative profile fields.
-   Players cannot directly write wallet claims, purchases, transaction
    index, score, inventory grants or audit logs.
-   Private diary reads/writes require ownership.
-   Public diary and public wish reads are allowed only for
    published/approved documents.
-   Private wishes are owner-only.
-   Admin paths require verified custom claims / server-side role
    checks.
-   Do not trust role names or player IDs supplied by the browser.
-   Backend uses privileged credentials and performs explicit
    authorization checks too.

Add emulator tests for every rule. Security rules are not a replacement
for API authorization.

------------------------------------------------------------------------

# 6. Authentication, eligibility and player onboarding

## 6.1 College email authentication

1.  User opens landing page.
2.  User enters college email.
3.  Authentication provider sends verification.
4.  Backend verifies the authenticated identity and verified-email
    state.
5.  Backend checks normalized email against the participant allowlist.
6.  If eligible, backend creates or resumes the player record.
7.  If ineligible, show a generic, helpful eligibility message without
    revealing allowlist contents.
8.  Player chooses display name and avatar.
9.  Player sees Frosty's short walkthrough and enters My Cottage /
    Village Map.

Use rate limits, generic login/recovery responses and abuse monitoring.
Do not rely only on an email-domain suffix if the event has a fixed
participant cap.

## 6.2 Player creation

Player creation must be idempotent: - Repeated callback or page refresh
must not create duplicate player records. - Use the authenticated UID as
the stable identity link. - Generate a unique immutable player ID on the
backend. - Initialize default resources and cottage configuration
exactly once. - Record onboarding completion state.

## 6.3 Explore-first behavior

Wallet connection is not part of initial registration. The following
work without a wallet: - Explore the village. - Visit free locations. -
Read public community progress. - Use free activities. - Write private
diary entries. - Leave private or public wishes. - Earn free
resources. - Decorate eligible free slots. - View profile and
achievements.

When a player selects `Claim event POL` or attempts a paid purchase,
start wallet setup.

## 6.4 Wallet connection and SIWE

1.  Connect an injected wallet or supported WalletConnect-compatible
    wallet.
2.  Detect chain ID. If not Amoy, ask the user to switch.
3.  Backend issues a cryptographically random, single-use nonce with a
    short expiry.
4.  Frontend requests a SIWE-compatible message signature.
5.  Backend validates message domain, URI, chain ID, nonce,
    issued-at/expiry, address and signature.
6.  Backend consumes nonce atomically.
7.  Backend binds the verified address to the player account subject to
    one-wallet/one-player rules.
8.  Record verification time and wallet address in restricted player
    data.

A SIWE signature proves wallet control for the challenge. It is not a
payment and does not authorize spending. Never request seed phrases or
private keys.

## 6.5 Wallet change / recovery

-   Require re-authentication to initiate a wallet change.
-   Require fresh proof of control for the new address.
-   Check whether the new address is already linked.
-   If the old wallet is inaccessible, route through a documented
    organizer recovery process with identity checks and audit logging.
-   Do not automatically issue a second allocation after wallet
    replacement.
-   Preserve claim history and one-time allocation invariant.

------------------------------------------------------------------------

# 7. Starter POL allocation system

## 7.1 Allocation policy

Rev 2.1 defines a one-time POL allocation funded by the event wallet,
with the exact amount configurable by the organizer.

The planning proposal is: - **0.001 POL per eligible participant** as
the initial allocation. - One allocation per eligible player. - No
automatic top-up. - The player must verify wallet ownership before
allocation. - The amount is a testnet convenience balance, not a
cash-equivalent reward.

The 0.001 POL value must be confirmed, converted to wei, budgeted
against expected participant count and approved before the worker is
enabled.

## 7.2 Claim state machine

``` text
NOT_STARTED
    │ eligible + wallet verified
    ▼
ELIGIBLE
    │ create durable claim intent
    ▼
QUEUED
    │ worker obtains signer nonce / prepares transaction
    ▼
SUBMITTED
    │ transaction hash persisted
    ▼
CONFIRMING
    ├── successful receipt + confirmation policy ──> CONFIRMED
    ├── reverted transaction ──────────────────────> FAILED
    └── RPC/worker interruption ───────────────────> RECONCILIATION_REQUIRED
```

Do not create a second transfer merely because a worker timed out.
Reconcile the original operation and signer nonce first.

## 7.3 Claim workflow

1.  Player clicks `Claim event POL`.
2.  Backend verifies authentication, eligibility, wallet binding and
    claim status.
3.  Backend transactionally creates one claim record with unique
    `operationId`.
4.  Backend checks global funding cap and pause flag.
5.  Durable queue receives the operation.
6.  Worker obtains a serialized signer nonce.
7.  Worker sends native POL to the verified wallet address.
8.  Worker immediately persists transaction hash and submitted state.
9.  Watcher waits for successful receipt and configured confirmation
    policy.
10. Backend marks claim confirmed and emits a player notification.
11. If interrupted, reconciliation searches by operation record, signer
    nonce and known hash before any retry.

## 7.4 Concurrency and crash safety

-   Use one durable queue/worker with serialized event-wallet nonce
    management.
-   Persist claim intent before broadcast.
-   Persist the transaction hash as soon as broadcast succeeds.
-   Use unique operation IDs and database transactions.
-   Add a global pause switch and per-player claim lock.
-   Retry only safe reads and known idempotent operations.
-   Never retry a transfer blindly after an ambiguous broadcast.
-   Reconcile pending nonces and transaction receipts after worker
    restart.
-   Alert on queue age, signer nonce gaps, failed receipts and low
    event-wallet balance.

## 7.5 Funding calculation

For `N` eligible users and allocation `A` POL:

`Allocation budget = N × A`

Add a separate gas budget for the event wallet's outgoing transfers. Do
not assume allocation value includes the gas paid by the organizer. The
required funding wallet balance must cover: - All planned allocations. -
Distribution transaction gas. - A controlled operational buffer.

The buffer must be selected after measuring actual Amoy gas and
participant count. Do not hard-code a guarantee based on a target
transaction fee.

## 7.6 Allocation acceptance tests

-   Ineligible email cannot claim.
-   Unverified wallet cannot claim.
-   Wrong-chain wallet cannot claim if chain check is required for the
    claim flow.
-   Duplicate button clicks create one operation.
-   Parallel requests create one operation.
-   Player cannot claim using a different unverified address.
-   Worker restart does not create a duplicate transfer.
-   RPC timeout after broadcast is reconciled safely.
-   Global cap prevents overspending.
-   Pause switch prevents new broadcasts.
-   Claim status is not client-writable.
-   Allocation appears in the Observatory only after chain data is
    indexed.

------------------------------------------------------------------------

# 8. Economy and market

## 8.1 Currency model

There are three separate concepts:

1.  **POL:** Native Polygon Amoy testnet token in the player's wallet.
    Used for purchase payment and network gas.
2.  **Play Money:** Off-chain in-game pricing unit. Not a token, not
    transferable, not redeemable and not cash.
3.  **Free resources:** Decorative Supplies, Snowflakes, Bells, Gift
    Tokens, Ingredients and Lanterns earned through free activities.

Fixed pricing convention from Rev 2.1:

`1 Play Money = 0.005 POL`

This is a game pricing rule, not a fiat exchange rate.

## 8.2 Price representation

Store canonical price as integer wei. Do not use floating point.

Examples from the specification:

  Item                      Play Money     POL
  ----------------------- ------------ -------
  Snowflake Ornament                 1   0.005
  Golden Star                        2   0.010
  Cottage Window Glow                2   0.010
  Pine Wreath                        3   0.015
  Warm Lantern                       5   0.025
  Grand Tree Decoration             10   0.050

The initial catalogue is configurable. Do not enable limited-stock items
in the first purchase release.

## 8.3 Catalogue model

`catalogueItems/{itemId}`: - `name` - `description` - `category` -
`assetId` - `playMoneyPrice` - `priceWei` - `scope` (`cottage`,
`common_tree`, `eligible_location`) - `allowedAnchorTypes` - `active` -
`createdAt` - `updatedAt`

The backend owns the catalogue. The client may request it but cannot set
the price.

## 8.4 Purchase quote creation

1.  Player selects an active catalogue item.
2.  Frontend requests a quote.
3.  Backend checks authentication, player state, wallet verification,
    item availability and purchase rules.
4.  Backend loads canonical item price and event recipient address.
5.  Backend creates a unique opaque purchase reference.
6.  Backend stores a quote bound to player, verified wallet, item,
    amount, recipient, chain and expiry.
7.  Frontend displays a purchase review.
8.  User confirms and wallet prompts for the direct native POL transfer.

Purchase quote must be short-lived and single-use. If the quote expires,
the player requests a new quote.

## 8.5 Purchase review UI

Show: - Item name and image. - What the item changes. - Price in Play
Money. - Exact POL amount. - Recipient address (shortened with copy
option). - Polygon Amoy Testnet indicator. - Estimated gas separately
from item price. - Estimated total. - Estimated remaining wallet
balance. - Clear statement that player confirms the transaction. - Clear
statement that gas is not paid to the event wallet. - What happens after
confirmation. - What happens if the transaction fails or fulfillment is
delayed.

Never describe estimated gas as a guaranteed fee.

## 8.6 Payment-reference decision

**OPEN --- must be resolved before purchases are enabled.**

A normal native POL transfer has no arbitrary application metadata. The
backend needs a reliable way to associate a chain transaction with a
unique purchase quote.

Evaluate and document one of these strategies:

-   **Minimal forwarding/payment-reference contract:** a small audited
    contract emits an event with an opaque purchase reference and
    transfers/receives the payment according to a carefully reviewed
    design.
-   **Alternative verifiable reference method:** only if it can reliably
    bind transaction sender, amount, recipient, quote and uniqueness
    without relying on ambiguous timing or client claims.

Do not launch with a fragile heuristic such as matching only amount and
approximate timestamp. Do not put college email or player ID on-chain.
Use opaque references only.

The final strategy must define: - Contract or transaction format. - What
the player signs. - Event fields. - Recipient and amount validation. -
Replay/duplicate handling. - Quote expiry behavior. - Confirmation
policy. - Refund or manual resolution policy. - Explorer display. - Test
cases and security review.

## 8.7 Backend transaction verification

The watcher must independently verify: - Chain ID is Amoy (`80002`). -
Transaction exists and has a successful receipt. - Sender equals the
player's verified wallet. - Recipient/payment destination matches the
quote's approved recipient. - Exact value equals the server-issued quote
amount. - Purchase reference matches the quote. - Quote belongs to the
player and wallet. - Quote has not expired under the defined policy. -
Transaction hash/reference has not been used. - Confirmation threshold
is met.

Only after verification may the purchase be marked fulfilled.

## 8.8 Idempotent fulfillment

Use a database transaction: 1. Lock/read quote and purchase record. 2.
Verify not already fulfilled. 3. Verify chain transaction and quote
association. 4. Create purchase record if absent. 5. Grant item to
inventory once. 6. Apply permitted decoration placement eligibility. 7.
Mark quote fulfilled and purchase fulfilled. 8. Write audit/event
record. 9. Commit atomically.

If a worker crashes, rerun the same operation safely. A second run must
not grant a second item.

## 8.9 Failure states

Support distinct states: - `QUOTE_CREATED` -
`AWAITING_WALLET_SIGNATURE` - `SUBMITTED` - `PENDING_CONFIRMATION` -
`CONFIRMED` - `VERIFYING` - `FULFILLED` - `REVERTED` - `EXPIRED` -
`UNMATCHED` - `RECONCILIATION_REQUIRED` - `MANUAL_REVIEW`

Explain status in plain language. Do not show "success" merely because
the wallet returned a hash.

------------------------------------------------------------------------

# 9. Blockchain indexer and Transaction Observatory

## 9.1 Indexer responsibilities

-   Read Amoy blocks using primary RPC.
-   Use fallback RPC if primary fails.
-   Track last processed block.
-   Index relevant event-wallet transfers and any selected
    payment-contract events.
-   Fetch transaction and receipt details.
-   Calculate gas fee as `gasUsed × effectiveGasPrice`.
-   Store normalized transaction data.
-   Associate chain activity with claims or purchases using verified
    references.
-   Reconcile missed blocks after downtime.
-   Handle reorganizations according to a documented confirmation
    policy.
-   Expose only filtered, privacy-safe data to clients.

## 9.2 Indexer processing

``` text
Scheduled / event-driven worker
  → read last processed block
  → fetch next bounded block range
  → identify relevant transactions/logs
  → fetch receipts
  → normalize and persist
  → associate with claim/purchase
  → update operation state idempotently
  → advance checkpoint only after durable processing
  → repeat
```

Checkpoint advancement must not skip a block whose relevant records
failed to persist.

## 9.3 Transaction states

Use distinct chain and game states:

  -----------------------------------------------------------------------
  Chain state             Game state              Meaning
  ----------------------- ----------------------- -----------------------
  Submitted               Awaiting verification   Wallet submitted a
                                                  transaction

  Pending                 Awaiting confirmation   Not yet sufficiently
                                                  confirmed

  Confirmed               Verifying               Chain receipt is
                                                  successful; backend
                                                  checks quote

  Confirmed               Fulfilled               Item/allocation is
                                                  applied to game state

  Reverted                Failed                  Chain execution failed

  Confirmed               Unmatched               Chain payment cannot be
                                                  safely linked

  Unknown                 Reconciliation required RPC/worker interruption
                                                  needs review
  -----------------------------------------------------------------------

## 9.4 Observatory screens

### Event Feed

-   Event-wide indexed transactions.
-   Allocation/purchase filters.
-   Status.
-   POL amount.
-   Timestamp.
-   Explorer link.
-   No private email, private player ID or private diary content.

### My Transactions

-   Current player's allocations and purchases.
-   Item name and purpose.
-   Amount and gas breakdown.
-   Status and fulfillment state.
-   Search/filter.

### Transaction Detail

-   Hash.
-   Network.
-   From / To.
-   Value.
-   Gas used.
-   Gas price.
-   Gas fee.
-   Block number and timestamp.
-   Purpose.
-   Purchase reference where safe.
-   Verification state.
-   Game fulfillment state.
-   Explorer link.

### Transaction Simulator / Review

Before signing, explain the purchase and estimate. It must not claim a
guaranteed final fee.

## 9.5 RPC resilience

-   Primary and fallback RPC endpoints.
-   Timeout and retry policy for reads.
-   Block-height lag monitor.
-   Last-indexed-block monitor.
-   Backfill/reconciliation command.
-   Alert on provider disagreement or persistent failures.
-   Never rely on the browser to tell the backend that a payment
    happened.

------------------------------------------------------------------------

# 10. Village map, cottage and decoration system

## 10.1 Map implementation

The map is fixed authored artwork. Use a rendering layer for: -
Background village illustration. - Interactive location hotspots. -
Ambient snowfall and lighting. - Curated milestone visual states. -
Decoration sprites rendered at predefined anchors. - Focus and selection
states.

Do not build: - Terrain editor. - Road editor. - Building placement. -
Free-form world object dragging. - User-generated location creation. -
Free camera/world editing tools.

## 10.2 Map asset contract

Create a documented map coordinate system: - Reference width and
height. - Scaling behavior. - Safe areas for UI overlays. - Hotspot IDs
and bounding regions. - Anchor IDs and anchor types. - Z-order/layer
definitions. - Milestone state visibility. - Asset version.

Store the map configuration as versioned JSON. Example conceptual shape:

``` json
{
  "mapVersion": "v1",
  "locations": [
    {
      "id": "christmas_market",
      "label": "Christmas Market",
      "hotspot": { "x": 0.62, "y": 0.38, "width": 0.12, "height": 0.10 }
    }
  ],
  "anchors": [
    {
      "id": "cottage_front_door",
      "scope": "cottage",
      "type": "door_decoration",
      "allowedCategories": ["wreath"]
    }
  ]
}
```

Coordinates above are illustrative only; actual values must come from
final map artwork.

## 10.3 Cottage configuration

Store selected item-to-anchor assignments, not arbitrary world
coordinates.

Validation: - Anchor exists in current map/cottage version. - Item is
owned. - Item is compatible with anchor type. - Anchor is not occupied
where exclusivity applies. - Player owns the cottage. - Requested change
is within permitted slot count. - Version conflict is handled safely.

## 10.4 Shared world state

Represent milestone progression as server-owned flags/configuration: -
Current visual stage. - Milestone thresholds. - Completed milestones. -
Enabled locations. - Lighting state. - Approved shared decorations.

Use state-driven asset layers rather than duplicating entire maps when
practical. Paid purchases must not alone complete a community milestone.
Use per-player caps where contribution counting is appropriate.

------------------------------------------------------------------------

# 11. Activities, resources, scoring and leaderboards

## 11.1 Activity lifecycle

1.  Client requests available activity/quest.
2.  Backend returns activity definition and eligibility.
3.  Player performs activity.
4.  Client submits completion evidence/reference.
5.  Backend validates the action against authoritative state.
6.  Backend checks duplicate event key and cap bucket.
7.  Backend awards free resource and/or points in a transaction.
8.  Backend records activity event.
9.  Leaderboard projection updates asynchronously or through a safe
    aggregate.

Never trust a client-submitted points total.

## 11.2 Daily reset

-   Default timezone: `Asia/Kolkata`.
-   Store timestamps in UTC.
-   Compute daily cap buckets using the configured event timezone.
-   Show reset time in the UI.
-   Test daylight/timezone boundary logic even if the event runs in one
    timezone.

## 11.3 Scoring rules

-   Paid purchases award zero leaderboard points.
-   POL spent awards zero points.
-   Play Money purchases award zero points.
-   Diary length or personal disclosure awards zero points.
-   Public sharing must not be required to earn points.
-   Free activity points are backend-calculated.
-   Daily and per-player caps prevent farming.
-   Duplicate completion requests do not award duplicate points.
-   Public leaderboard uses display names/aliases only, not email or
    wallet address.

## 11.4 Resources

Keep resource definitions, earning sources, sinks and caps in
configuration.

  -----------------------------------------------------------------------
  Resource                Earned from             Used for
  ----------------------- ----------------------- -----------------------
  Decorative Supplies     Quests and activities   Eligible decoration
                                                  slots

  Snowflakes              Exploration and         Free decorations
                          activities              

  Bells                   Daily quests and        Non-paid unlocks
                          milestones              

  Gift Tokens             Participation and       Eligible virtual gifts
                          quests                  

  Ingredients             Free activities         Kitchen recipes

  Lanterns                Shared activities       Village lighting
                                                  milestones
  -----------------------------------------------------------------------

Do not create a resource without a defined source and meaningful use.

## 11.5 Leaderboards and achievements

-   Backend generates ranking snapshots.
-   Define tie-breaking rules.
-   Use category-based rankings if needed.
-   Display scoring explanation.
-   Do not expose wallet addresses or emails.
-   Achievements must not require paid spending.
-   Anonymous/pseudonymous display rules must be respected.

------------------------------------------------------------------------

# 12. Diary, wishes, social and moderation

## 12.1 Diary

-   Private by default.
-   Private entries stored in `privateDiaryEntries`.
-   Publishing creates a distinct public post.
-   Public sharing requires explicit visibility selection.
-   Never put diary content on-chain.
-   Do not award points for length or disclosure.
-   Explain that anonymous posts may still be inferable in a small
    community.
-   Access for security/legal operations must follow the disclosed
    policy.

## 12.2 Wishing Well

Visibility: - Private. - Public under display name. - Public anonymous.

Implement separate private/public storage. Public content supports
reactions, report action and moderation status. Do not promise wishes
will be fulfilled in real life.

## 12.3 Moderation

Required: - Report content/player. - Block unwanted interactions. -
Moderator queue. - Review, dismiss, hide, remove or escalate actions
according to policy. - Audit log for moderator actions. - Role-based
access. - Abuse rate limits. - Clear user-facing report outcome where
appropriate.

Private diary content is not part of the normal moderation queue. Do not
expose private diary content through moderation screens.

## 12.4 Optional social modules

Secret Santa, Post Office and cottage visiting must include: - Explicit
opt-in and clear privacy explanation. - Block/report controls. - Safe
handling of opt-out and unmatched participants. - No public exposure of
recipient identity. - No on-chain player IDs or email. - No paid-action
leaderboard points. - Admin intervention and escalation policy.

------------------------------------------------------------------------

# 13. Backend API plan

Use versioned JSON APIs. All endpoints require authentication unless
explicitly public. Validate input with shared schemas. Use consistent
error responses and request IDs.

## 13.1 Authentication and player

  Method    Endpoint                         Purpose
  --------- -------------------------------- ---------------------------------
  `GET`     `/v1/me`                         Current player summary
  `POST`    `/v1/onboarding/complete`        Complete identity setup
  `PATCH`   `/v1/me/profile`                 Update permitted profile fields
  `GET`     `/v1/players/:id/public`         Public player projection
  `POST`    `/v1/account/export-request`     Request data export
  `POST`    `/v1/account/deletion-request`   Request deletion/review

## 13.2 Village and inventory

  ------------------------------------------------------------------------------
  Method                  Endpoint                       Purpose
  ----------------------- ------------------------------ -----------------------
  `GET`                   `/v1/village/state`            Current public village
                                                         state

  `GET`                   `/v1/village/locations`        Location metadata

  `GET`                   `/v1/cottage/me`               Player cottage
                                                         configuration

  `PUT`                   `/v1/cottage/me/decorations`   Save validated anchor
                                                         assignments

  `GET`                   `/v1/inventory`                Player
                                                         inventory/resources

  `GET`                   `/v1/catalogue`                Active catalogue items
  ------------------------------------------------------------------------------

## 13.3 Diary and wishes

  Method    Endpoint                   Purpose
  --------- -------------------------- --------------------------------------
  `GET`     `/v1/diary/private`        Own private entries
  `POST`    `/v1/diary/private`        Create private entry
  `PATCH`   `/v1/diary/private/:id`    Update own private entry
  `POST`    `/v1/diary/publish`        Explicitly publish selected content
  `GET`     `/v1/diary/community`      Public diary feed
  `POST`    `/v1/wishes`               Create wish with selected visibility
  `GET`     `/v1/wishes/community`     Public wishes
  `POST`    `/v1/content/:id/report`   Report public content

## 13.4 Activities and progression

  -------------------------------------------------------------------------------
  Method                  Endpoint                        Purpose
  ----------------------- ------------------------------- -----------------------
  `GET`                   `/v1/activities`                Available activities

  `POST`                  `/v1/activities/:id/complete`   Submit completion for
                                                          validation

  `GET`                   `/v1/quests/today`              Daily quest state

  `GET`                   `/v1/leaderboards`              Leaderboard snapshot

  `GET`                   `/v1/achievements/me`           Own achievements

  `POST`                  `/v1/tree/contributions`        Submit eligible tree
                                                          contribution
  -------------------------------------------------------------------------------

## 13.5 Wallet and distribution

  Method   Endpoint                   Purpose
  -------- -------------------------- -------------------------------------
  `POST`   `/v1/wallet/siwe/nonce`    Issue nonce
  `POST`   `/v1/wallet/siwe/verify`   Verify signature and bind wallet
  `GET`    `/v1/wallet/status`        Wallet verification and claim state
  `POST`   `/v1/wallet/claim`         Create one-time allocation claim
  `GET`    `/v1/wallet/claim`         Claim status

The claim endpoint creates an operation; it does not synchronously send
a transfer from the request handler.

## 13.6 Purchases and Observatory

  --------------------------------------------------------------------------------------
  Method                  Endpoint                               Purpose
  ----------------------- -------------------------------------- -----------------------
  `POST`                  `/v1/purchase-quotes`                  Create server-issued
                                                                 quote

  `GET`                   `/v1/purchase-quotes/:id`              Read quote status

  `POST`                  `/v1/purchases/submit-hash`            Optional hash hint;
                                                                 never treated as proof

  `GET`                   `/v1/purchases`                        Player purchase history

  `GET`                   `/v1/purchases/:id`                    Purchase status

  `GET`                   `/v1/observatory/feed`                 Privacy-filtered event
                                                                 feed

  `GET`                   `/v1/observatory/me`                   Own transactions

  `GET`                   `/v1/observatory/transactions/:hash`   Transaction detail
                                                                 projection
  --------------------------------------------------------------------------------------

## 13.7 Admin APIs

All require server-verified admin roles and audit logging.

-   `GET /v1/admin/overview`
-   `GET /v1/admin/participants`
-   `POST /v1/admin/allowlist/import`
-   `GET /v1/admin/distributions`
-   `POST /v1/admin/distributions/:id/reconcile`
-   `POST /v1/admin/distributions/pause`
-   `GET /v1/admin/purchases/unmatched`
-   `POST /v1/admin/purchases/:id/reconcile`
-   `GET /v1/admin/reports`
-   `POST /v1/admin/reports/:id/action`
-   `GET /v1/admin/audit-logs`
-   `PATCH /v1/admin/config`

Do not expose a generic admin endpoint that accepts arbitrary database
paths or arbitrary wallet transfers.

------------------------------------------------------------------------

# 14. UI implementation inventory

Implement screens from the product specification in feature groups.

## 14.1 Public and onboarding

-   S01 Landing.
-   S02 College email login.
-   S03 Email verification.
-   S04 Player identity.
-   S05 Frosty walkthrough.

## 14.2 Core game

-   S06 Home / My Cottage.
-   S07 Village Map.
-   S08 Location detail panel.
-   S09 Wallet setup.
-   S10 Market.
-   S11 Item detail.
-   S12 Purchase review.
-   S13 Purchase status.
-   S14 Inventory.
-   S15 Common Christmas Tree.
-   S16 Christmas Diary.
-   S17 Wishing Well.
-   S18 Activities / Daily Quests.
-   S19 Hall of Fame.
-   S20 Achievements.
-   S21 Player Profile and Settings.

Use the exact screen numbering in the design source when mapping
existing Figma frames; the list above is grouped by implementation
responsibility, not a replacement for the source screen IDs.

## 14.3 Blockchain / Observatory

-   Event Feed.
-   My Transactions.
-   Transaction Detail.
-   Transaction Preview / Simulator.
-   Wallet safety and network help.

## 14.4 Admin and optional screens

-   Admin overview.
-   Participant and wallet administration.
-   Distribution queue and retries.
-   Purchase reconciliation.
-   Reports and moderation.
-   Privacy/data request management.
-   Economy and event configuration.
-   Audit logs.
-   Optional Post Office / Secret Santa.
-   Optional Kitchen.
-   Cottage editor and visiting.
-   Final Christmas Celebration.
-   How It Works / Wallet Safety.

## 14.5 Shared components

Global: - `AppHeader` - `PlayerIdentity` - `WalletStatus` -
`PolBalance` - `PlayMoneyPrice` - `ResourceBar` - `MainNavigation` -
`MobileBottomNavigation` - `FrostyGuideButton` - `NotificationBell`

World: - `VillageMap` - `MapLocation` - `LocationDetailPanel` -
`PlayerCottagePreview` - `BuildingCard` - `DecorationPreview` -
`CommunityProgress` - `MilestoneCard`

Commerce: - `MarketItemCard` - `ItemDetailPanel` - `PurchaseQuote` -
`PurchaseReview` - `GasEstimate` - `TransactionStatus` -
`TransactionExplorerLink`

Observatory: - `TransactionFeed` - `TransactionRow` -
`TransactionDetail` - `TransactionTimeline` - `PolFlowDiagram` -
`TransactionFilters`

Social: - `DiaryEntryCard` - `DiaryEditor` - `VisibilitySelector` -
`WishCard` - `WishComposer` - `GiftCard` - `ReportAction`

Progress: - `LeaderboardTabs` - `LeaderboardRow` - `TopThreePodium` -
`ContributionScore` - `AchievementBadge` - `QuestCard` - `ProgressBar`

Admin: - `AdminMetricCard` - `ParticipantTable` - `DistributionQueue` -
`UnmatchedTransactionRow` - `ModerationQueue` - `AuditLogTable`

System: - `EmptyState` - `LoadingState` - `ErrorState` -
`ConfirmationDialog` - `ToastNotification` - `SkeletonCard` -
`NetworkWarning` - `WalletConnectDialog`

Interactive components need default, hover, pressed, focus, disabled,
loading, success and error states where relevant.

------------------------------------------------------------------------

# 15. Design system and accessibility

## 15.1 Visual direction

Cozy 2D isometric pixel-art winter village, warm lighting, deep
winter-night atmosphere, snow-covered cottages, pine trees, lanterns,
glowing windows, central Christmas Tree, gentle snowfall and Frosty
guide character.

Avoid generic DeFi styling, excessive neon crypto styling, tiny
map-overlay text, too many popups and map-only controls.

## 15.2 Design tokens from Rev 2.1

  Token             Hex         Use
  ----------------- ----------- ----------------------------
  `night-900`       `#17243B`   Dark header/night surfaces
  `winter-700`      `#29465A`   Secondary dark blue
  `snow-100`        `#DDEBF0`   Light backgrounds
  `snow-200`        `#C7DCE4`   Borders/secondary surfaces
  `christmas-red`   `#C84F4F`   Festive accent
  `pine-green`      `#668A70`   Positive accent
  `golden-light`    `#E8B95E`   Highlights/rewards
  `ink-900`         `#243342`   Primary text
  `muted-600`       `#657786`   Secondary text

Check contrast before using accents as normal-sized text. Meet WCAG AA:
4.5:1 for normal text and 3:1 for large text.

## 15.3 Typography and layout

-   Readable sans-serif for body and UI.
-   Display face only for major headings.
-   No pixel font for body, diary or transaction details.
-   Tabular numerals for balances/prices.
-   Rounded cards, consistent radii and spacing.
-   One primary action per panel.
-   Plain high-contrast transaction surfaces.
-   Large touch targets and visible focus states.

## 15.4 Responsive behavior

Desktop: - Map occupies most viewport. - Side panels preserve map
context. - Compact global header. - Keyboard-accessible hotspots.

Tablet: - Scale map while retaining readable hotspots. - Larger overlays
and visible navigation. - Avoid dense card grids.

Mobile: - Dedicated map layout and bottom navigation. - Location details
in bottom sheets. - Large touch targets. - No hover-only behavior. -
Wallet deep-link and return-to-game tests. - Essential screens usable at
browser zoom/text scaling.

## 15.5 Accessibility checklist

-   WCAG AA contrast.
-   Keyboard navigation and visible focus.
-   Accessible labels for icons.
-   Reduced-motion setting.
-   Screen-reader descriptions for important illustrations.
-   HTML location list alternative to map hotspots.
-   Accessible transaction timeline/table.
-   Do not communicate transaction state by colour alone.
-   Support browser zoom and text scaling.
-   Avoid essential controls existing only inside a canvas.

------------------------------------------------------------------------

# 16. Security implementation checklist

## 16.1 Authentication and privacy

-   [ ] Verified college email.
-   [ ] Explicit allowlist.
-   [ ] Generic login/recovery errors to limit account enumeration.
-   [ ] Rate limits and abuse detection.
-   [ ] Server-verified auth identity on every protected request.
-   [ ] Private/public collections separated.
-   [ ] No private email/wallet association in public APIs.
-   [ ] Clear privacy policy and retention period.

## 16.2 Wallet

-   [ ] SIWE nonce generated with cryptographic randomness.
-   [ ] Nonce is single-use and expires.
-   [ ] Domain, URI, chain and address verified.
-   [ ] Replay protection.
-   [ ] Wallet-to-player uniqueness.
-   [ ] Wallet change requires re-verification.
-   [ ] No seed phrase/private key collection.
-   [ ] Login signature never treated as payment authorization.

## 16.3 Distribution

-   [ ] Dedicated event wallet.
-   [ ] Protected signer.
-   [ ] Allowlist.
-   [ ] Global funding cap.
-   [ ] Per-player allocation cap.
-   [ ] Durable claim intent.
-   [ ] Serialized signer nonce manager.
-   [ ] Pause switch.
-   [ ] Retry/reconciliation.
-   [ ] Audit logs.
-   [ ] Worker restart and ambiguous broadcast tests.

## 16.4 Purchases

-   [ ] Server-issued quote.
-   [ ] Server-owned catalogue price.
-   [ ] Quote binds player, wallet, amount, recipient, chain and expiry.
-   [ ] Verified sender.
-   [ ] Verified recipient.
-   [ ] Exact amount.
-   [ ] Correct chain.
-   [ ] Successful receipt.
-   [ ] Unique reference.
-   [ ] Idempotent fulfillment.
-   [ ] Browser closure recovery.
-   [ ] Unmatched payment workflow.
-   [ ] Published refund/manual-resolution policy.

## 16.5 Firestore and backend

-   [ ] Default-deny rules.
-   [ ] Private/public separation.
-   [ ] Owner checks on every private read/write.
-   [ ] Backend-only authoritative writes.
-   [ ] Admin role checks server-side.
-   [ ] Rate limiting.
-   [ ] Input validation.
-   [ ] Audit logs for privileged operations.
-   [ ] Automated rules tests.

## 16.6 Game integrity

-   [ ] Backend validates activity completion.
-   [ ] Duplicate event prevention.
-   [ ] Daily/per-player caps.
-   [ ] Paid actions award zero points.
-   [ ] Inventory changes are server-authoritative.
-   [ ] Decoration slot compatibility enforced server-side.
-   [ ] Milestone state is backend-controlled.

------------------------------------------------------------------------

# 17. Testing strategy

## 17.1 Unit tests

Test: - Email normalization and allowlist checks. - Player creation
idempotency. - SIWE message validation. - Quote expiry and amount
calculations. - Wei conversion and formatting. - Gas fee calculation. -
Decoration anchor compatibility. - Activity scoring and caps. -
Visibility rules. - Transaction state transitions. - Idempotency keys.

## 17.2 Integration tests

Test: - Authentication provider + backend. - Firestore security rules in
emulator. - SIWE nonce issue/verify/consume. - Queue worker +
event-wallet signer. - Worker restart and reconciliation. - Amoy RPC
primary/fallback. - Purchase quote → transaction → watcher →
fulfillment. - Observatory indexing and filtered response. - Admin role
enforcement and audit logs.

## 17.3 End-to-end tests

Scenarios: 1. New eligible participant signs in and explores without a
wallet. 2. Participant completes a free quest and earns resources. 3.
Participant saves a private diary entry; another participant cannot read
it. 4. Participant publishes a wish with chosen visibility. 5.
Participant decorates only an allowed cottage anchor. 6. Participant
connects wallet and signs SIWE. 7. Eligible participant claims exactly
one allocation. 8. Duplicate claim request does not create another
transfer. 9. Participant requests a purchase quote and sees
amount/recipient/gas. 10. Participant rejects wallet transaction; no
item is granted. 11. Participant submits a valid purchase; backend
verifies and fulfills once. 12. Browser closes after transaction
submission; watcher still detects it. 13.
Invalid/wrong-chain/wrong-amount payment is not fulfilled. 14.
Transaction appears in Observatory with explorer link. 15. Paid action
does not change leaderboard score. 16. Admin can pause distribution and
reconcile an unmatched payment. 17. Mobile wallet handoff returns to the
correct purchase state.

## 17.4 Required security tests from Rev 2.1

-   Replayed SIWE signature.
-   Expired nonce.
-   Wrong domain.
-   Wrong chain.
-   Wallet linked to another account.
-   Duplicate claim requests in parallel.
-   Worker crash before and after broadcast.
-   Distribution nonce collision.
-   Fake transaction hash from client.
-   Wrong sender.
-   Wrong recipient.
-   Wrong amount.
-   Wrong chain transaction.
-   Failed/reverted transaction.
-   Duplicate fulfillment request.
-   Expired purchase quote.
-   Reused purchase reference.
-   Browser closed after wallet submission.
-   RPC downtime and missed-block reconciliation.
-   Unauthorized read of private diary.
-   Public client access to private email/wallet association.
-   Client-side score manipulation.
-   Admin endpoint called by normal player.
-   Anonymous content leaking player ID.
-   Paid ornament attempting to award points.

## 17.5 Usability tests

Test with people unfamiliar with the concept: - Can they enter without
connecting a wallet? - Can they find a free activity? - Do they
understand when a wallet is needed? - Can they distinguish a login
signature from a payment? - Can they identify item price and gas
separately? - Do they understand that they authorize their own
transaction? - Can they find their transaction afterward? - Can they
interpret pending vs confirmed? - Can they choose private vs public
diary visibility? - Can they use the accessible location list instead of
the map?

Record completion rate, errors and confusion points. Fix blockers before
adding visual polish.

------------------------------------------------------------------------

# 18. Implementation workstreams and task breakdown

## Workstream 0 --- Repository and engineering foundation

-   [ ] Create monorepo and package manager setup.
-   [ ] Configure TypeScript strict mode.
-   [ ] Configure linting, formatting and test runner.
-   [ ] Add CI for install, lint, typecheck and tests.
-   [ ] Add `.env.example` and configuration validation.
-   [ ] Set up local Firebase emulators or selected backend local
    environment.
-   [ ] Add shared domain types and validation schemas.
-   [ ] Add architecture decision record template.
-   [ ] Create staging and production project configuration.

**Gate:** A clean checkout can install, run, test and build locally and
in CI.

## Workstream 1 --- Product/design foundation

-   [ ] Confirm map art direction.
-   [ ] Finalize fixed village map artwork.
-   [ ] Define map coordinate system and hotspot IDs.
-   [ ] Define decoration anchors and compatibility rules.
-   [ ] Create milestone visual states.
-   [ ] Define typography, colour, spacing and responsive tokens.
-   [ ] Build component library and accessible states.
-   [ ] Prototype explore-first onboarding.
-   [ ] Review navigation without map-only dependencies.

**Gate:** New users understand and navigate the village without wallet
setup.

## Workstream 2 --- Core application and persistence

-   [ ] Build app shell and routing.
-   [ ] Implement college email login and verification.
-   [ ] Implement allowlist eligibility.
-   [ ] Create player ID/profile idempotently.
-   [ ] Implement onboarding and Frosty walkthrough.
-   [ ] Implement home/My Cottage.
-   [ ] Implement village map and location panels.
-   [ ] Implement inventory and free resources.
-   [ ] Implement diary with private/public separation.
-   [ ] Implement wishes and reporting.
-   [ ] Implement free activities and daily quests.
-   [ ] Implement decoration anchor validation.
-   [ ] Implement persistence and return-session behavior.
-   [ ] Add security rules and tests.

**Gate:** Players use core free features and return without losing
state; private content remains private.

## Workstream 3 --- Wallet and distribution

-   [ ] Select wallet connector and chain library.
-   [ ] Implement Amoy chain detection/switching.
-   [ ] Implement SIWE nonce issue and verification.
-   [ ] Implement wallet binding and recovery rules.
-   [ ] Finalize allowlist import and duplicate policy.
-   [ ] Confirm allocation amount (proposed 0.001 POL).
-   [ ] Confirm participant count and funding cap.
-   [ ] Set up protected event-wallet signer.
-   [ ] Implement durable claim operation and queue.
-   [ ] Implement serialized nonce management.
-   [ ] Implement chain watcher and reconciliation.
-   [ ] Implement claim status UI.
-   [ ] Add admin pause and retry/reconcile tools.
-   [ ] Test concurrency, crash and RPC failure.

**Gate:** Eligible participant receives exactly one allocation, with
safe recovery after interruption.

## Workstream 4 --- Economy and purchases

-   [ ] Finalize item catalogue.
-   [ ] Implement Play Money and POL price display.
-   [ ] Store prices as integer wei.
-   [ ] Implement quote creation and expiry.
-   [ ] Decide payment-reference architecture.
-   [ ] If contract selected, implement, test and review minimal
    contract.
-   [ ] Implement purchase review and wallet send flow.
-   [ ] Implement backend watcher verification.
-   [ ] Implement idempotent fulfillment.
-   [ ] Implement pending/reverted/unmatched states.
-   [ ] Implement admin purchase reconciliation.
-   [ ] Test duplicate, invalid and delayed transactions.

**Gate:** Player independently purchases an item; invalid or duplicate
payments never grant duplicate items.

## Workstream 5 --- Transaction Observatory

-   [ ] Implement block indexer.
-   [ ] Implement primary/fallback RPC.
-   [ ] Implement checkpointing and backfill.
-   [ ] Implement transaction normalization.
-   [ ] Implement event feed projection.
-   [ ] Implement My Transactions.
-   [ ] Implement transaction detail.
-   [ ] Implement gas/value calculation.
-   [ ] Add explorer links.
-   [ ] Add admin reconciliation.
-   [ ] Add indexing delay and RPC alerts.

**Gate:** A player can inspect an actual Amoy transaction and understand
payment and fulfillment state.

## Workstream 6 --- Community progression

-   [ ] Implement common tree contributions.
-   [ ] Implement free resource earning/spending.
-   [ ] Implement server-side activity validation.
-   [ ] Implement contribution score and caps.
-   [ ] Implement leaderboard snapshots.
-   [ ] Implement achievements.
-   [ ] Implement milestone thresholds and visual state transitions.
-   [ ] Test paid-action score invariance.
-   [ ] Test duplicate completion and farming attempts.

**Gate:** No paid action awards points; scoring caps and duplicate
validation pass.

## Workstream 7 --- Organizer operations and moderation

-   [ ] Implement admin dashboard.
-   [ ] Implement participant administration.
-   [ ] Implement distribution queue view.
-   [ ] Implement purchase reconciliation.
-   [ ] Implement reports and moderation.
-   [ ] Implement blocks.
-   [ ] Implement data export/deletion request workflow.
-   [ ] Implement event/economy configuration.
-   [ ] Implement immutable/append-only audit records.
-   [ ] Define incident and support runbooks.

**Gate:** Organizers can operate and support the event without direct
database edits or unsafe wallet handling.

## Workstream 8 --- Optional social features and polish

-   [ ] Secret Santa opt-in and matching.
-   [ ] Post Office greetings and gifting.
-   [ ] Kitchen collaboration.
-   [ ] Cottage visiting.
-   [ ] Additional decoration sets.
-   [ ] Additional ambient animations.
-   [ ] Final Christmas Celebration.
-   [ ] Performance and accessibility polish.

**Gate:** Each optional feature passes its own privacy, moderation,
abuse and usability tests.

------------------------------------------------------------------------

# 19. Deployment and operations

## 19.1 Deployment pipeline

1.  Developer opens pull request.
2.  CI runs lint, typecheck, unit tests, rules tests and build.
3.  Review security-sensitive changes separately.
4.  Deploy to staging.
5.  Run integration and end-to-end tests on Amoy.
6.  Verify config and chain ID.
7.  Approve production deployment.
8.  Deploy frontend/backend.
9.  Run smoke tests.
10. Monitor errors, queues, RPC and transaction state.

Never deploy a new signer or purchase flow directly to production
without staging verification.

## 19.2 Pre-launch checklist

### Product

-   [ ] Landing and onboarding copy reviewed.
-   [ ] Map and all location hotspots verified.
-   [ ] Free activities work.
-   [ ] Private diary and wish behavior verified.
-   [ ] Decoration anchors are correct.
-   [ ] Mobile layouts tested.

### Identity

-   [ ] Participant allowlist imported and reviewed.
-   [ ] Email verification tested.
-   [ ] Duplicate account policy tested.
-   [ ] Admin accounts verified and least-privilege.

### Wallet

-   [ ] Amoy chain ID verified as `80002`.
-   [ ] Event wallet address reviewed by two organizers.
-   [ ] Signer protected in secret manager.
-   [ ] Allocation amount approved.
-   [ ] Funding cap configured.
-   [ ] Distribution pause switch tested.
-   [ ] Claim idempotency and reconciliation tested.

### Purchases

-   [ ] Payment-reference decision documented.
-   [ ] Catalogue prices reviewed.
-   [ ] Recipient address verified.
-   [ ] Quote expiry tested.
-   [ ] Backend watcher tested.
-   [ ] Fulfillment idempotency tested.
-   [ ] Refund/manual-resolution policy published.

### Observatory

-   [ ] Primary/fallback RPC configured.
-   [ ] Indexer checkpoint and backfill tested.
-   [ ] Explorer links correct.
-   [ ] Private data excluded from public feed.

### Operations

-   [ ] Alerts configured.
-   [ ] Support contacts published.
-   [ ] Moderation policy and escalation path ready.
-   [ ] Data retention policy published.
-   [ ] Incident runbook ready.
-   [ ] Backup/restore procedure tested.

## 19.3 Monitoring

Monitor: - Login and verification failures. - API error rate and
latency. - Frontend crash/error rate. - Database errors. - RPC health
and block lag. - Last indexed block. - Distribution queue depth and
age. - Pending claims. - Failed claims. - Event-wallet balance. -
Unmatched payments. - Purchase fulfillment delay. - Duplicate processing
attempts. - Moderation queue age.

Set service targets only after load and RPC testing. Do not claim a
transaction indexing or page-load guarantee that has not been measured.

## 19.4 Incident procedures

### Event wallet compromise

-   Pause distribution and purchases.
-   Disable signer access.
-   Notify authorized organizers.
-   Review recent transactions and audit logs.
-   Rotate credentials through the approved procedure.
-   Resume only after security review.

### RPC outage

-   Switch to fallback provider.
-   Pause unsafe state transitions if transaction verification is
    uncertain.
-   Keep user-visible state as pending/reconciliation required.
-   Backfill missed blocks after recovery.

### Duplicate/incorrect fulfillment

-   Disable affected fulfillment worker.
-   Preserve transaction and audit evidence.
-   Reconcile database and chain state.
-   Correct inventory through audited compensating operation.
-   Add regression test before re-enabling.

### Private data exposure

-   Restrict affected endpoints/permissions.
-   Preserve logs.
-   Assess affected records.
-   Follow the disclosed incident and notification policy.
-   Fix and test access boundaries before restoring.

------------------------------------------------------------------------

# 20. Open decisions register

Resolve these before the dependent feature is enabled.

  ------------------------------------------------------------------------
  ID                      Decision                Required before
  ----------------------- ----------------------- ------------------------
  D01                     Exact participant       Public onboarding
                          allowlist and           
                          registration method     

  D02                     Expected participant    Funding and hosting
                          count and concurrent    
                          load                    

  D03                     Starter allocation      Distribution
                          amount; proposal is     
                          0.001 POL/user          

  D04                     Event wallet address    Distribution/purchases
                          and authorized          
                          operators               

  D05                     Global funding cap and  Distribution
                          operational gas reserve 

  D06                     Payment reference:      Purchases
                          minimal contract or     
                          another reliable method 

  D07                     Primary/fallback RPC    Chain watcher
                          providers               

  D08                     Confirmation threshold  Claims/purchases
                          and reorg policy        

  D09                     Final item catalogue    Purchases
                          and prices              

  D10                     Resource earn/spend     Progression
                          balance and point caps  

  D11                     Event duration and      Quests
                          activity calendar       

  D12                     Moderation policy and   Public social features
                          escalation contacts     

  D13                     Data retention and      Launch
                          memory-book consent     
                          wording                 

  D14                     Hosting provider and    Production
                          expected load           

  D15                     Secret Santa, cottage   Optional release
                          visits and optional     
                          modules                 
  ------------------------------------------------------------------------

### Gas-cost note

A proposed target of `0.000001 POL` per transaction is not a guaranteed
transaction cost. Network fees are calculated from gas used and
effective gas price. A simple native transfer and a contract interaction
have different gas requirements. Measure representative Amoy
transactions and display estimates; never promise a fixed fee unless the
network and transaction design genuinely guarantee it.

------------------------------------------------------------------------

# 21. Definition of done

FROSTBOUND is ready for event launch only when:

-   [ ] A new eligible participant can sign in and explore without a
    wallet.
-   [ ] Player identity and state persist.
-   [ ] The village remains fixed and coherent.
-   [ ] Decorations can only occupy approved anchors.
-   [ ] Free activities work and are validated server-side.
-   [ ] Private diary entries cannot be read by other players.
-   [ ] Public content has report/moderation controls.
-   [ ] Wallet ownership is verified with single-use SIWE.
-   [ ] Event POL claim is one-time, capped and crash-safe.
-   [ ] Player purchases are independently authorized by the player.
-   [ ] Backend verifies every purchase before fulfillment.
-   [ ] Duplicate or invalid payments never grant duplicate items.
-   [ ] Paid actions award zero contribution points.
-   [ ] Transaction Observatory reflects indexed chain data.
-   [ ] Admin actions are role-restricted and audited.
-   [ ] Mobile and desktop flows pass usability tests.
-   [ ] Accessibility alternatives exist for map interactions.
-   [ ] Monitoring, support and incident runbooks are ready.
-   [ ] All open decisions required for enabled features are resolved.

------------------------------------------------------------------------

# 22. Recommended immediate execution order

Do not begin by building every screen or integrating blockchain
immediately.

1.  **Audit/create the repository foundation:** React/Vite/TypeScript,
    routing, shared types, CI, environment validation.
2.  **Finalize the fixed map contract:** artwork, coordinates, hotspots,
    anchor IDs and milestone layers.
3.  **Build explore-first onboarding:** college email, allowlist, player
    ID and profile.
4.  **Build the core village:** map, location panels, cottage, inventory
    and persistence.
5.  **Build free activities and privacy-safe content:** diary, wishes,
    quests, tree and resources.
6.  **Harden backend authority:** security rules, validation,
    server-side scoring and audit records.
7.  **Add wallet connection and SIWE:** test ownership verification
    before any funding.
8.  **Implement POL allocation:** durable queue, signer protection,
    idempotency and reconciliation.
9.  **Resolve payment-reference architecture:** do not guess or ship
    heuristic matching.
10. **Implement purchases and fulfillment:** quote, wallet confirmation,
    watcher, verification and inventory grant.
11. **Build the Transaction Observatory:** indexer, transaction details
    and explorer links.
12. **Complete admin operations, security tests, mobile QA and launch
    rehearsal.**

The first development milestone should be a complete wallet-free
vertical slice: login → player identity → cottage → village map → one
free activity → saved progress → return session. This validates the
heart of FROSTBOUND before introducing blockchain complexity.

------------------------------------------------------------------------

## Final implementation principle

Build the Christmas village first, make the free experience complete,
then add wallet functionality as an optional and carefully verified
layer. The world is the product; POL and the Transaction Observatory
support the experience rather than define it.

**A Little World. A Thousand Little Moments. One Christmas.**
