# FROSTBOUND — Issue Completion Order

**Purpose:** Recommended order for completing the 36 existing GitHub issues.  
**Repository:** `Betalabs-Blockchain-Club/FrostBound`  
**Basis:** FROSTBOUND GitHub Issue Backlog (36 issues) and the modular implementation plan.

> This is an execution order, not a requirement to work on one issue at a time. Issues in the same wave can proceed in parallel when their listed dependencies and shared contracts are respected.

---

## 1. Completion strategy

Work in dependency-aware waves:

1. Establish repository structure, shared contracts, tooling and authored assets.
2. Build the core app shell, authentication and fixed village experience.
3. Complete the wallet-free player experience: cottage, diary, wishes and activities.
4. Develop wallet, POL allocation, market and payment systems as separate gated workstreams.
5. Complete Observatory, admin and optional social features.
6. Run integration tests, responsive/accessibility review and launch readiness.

**Core product priority:** The village and its free activities must remain usable without connecting a wallet. Wallet allocation and purchases are separate features and must not block the wallet-free core journey.

**World constraint:** The village is a fixed, pre-designed environment. Players explore and interact with configured locations; they do not build buildings, reshape terrain, move map structures or freely place decorations. Cottage decoration uses predefined anchors only.

---

## 2. Recommended completion waves

### Wave 0 — Project foundation and parallel preparation

Complete or start these first:

| Order | Issue | Work |
|---:|---|---|
| 1 | **#1** | Set up repository structure and development tooling |
| 2 | **#2** | Define shared domain contracts and API conventions |
| 3 | **#3** | Add CI pipeline and test scaffolding |
| 4 | **#4** | Create FROSTBOUND design system and reusable UI components |
| 5 | **#5** | Produce fixed village map and location manifest |
| 6 | **#6** | Prepare cottage, decoration, and anchor assets |

**Parallel work:** #3, #4, #5 and #6 can proceed alongside #2 after the initial repository structure exists. Keep shared types, location IDs, item IDs and anchor IDs coordinated.

**Exit condition:** Frontend/backend boundaries, shared contracts, CI checks, design tokens, fixed-map asset/manifest and cottage anchor manifest are available.

### Wave 1 — Authentication and application entry

| Order | Issue | Work |
|---:|---|---|
| 7 | **#7** | Implement college email authentication and eligibility checks |
| 8 | **#9** | Build application shell, navigation, and responsive layouts |
| 9 | **#8** | Implement player profile, onboarding, and session restoration |

#9 can be developed with mock player data while #7 is in progress. #8 depends on authentication and shared contracts.

**Exit condition:** A participant can sign in with an eligible college email, create/restore a player identity and reach the authenticated app shell.

### Wave 2 — Fixed village experience

| Order | Issue | Work |
|---:|---|---|
| 10 | **#10** | Implement interactive village map and location panels |
| 11 | **#11** | Implement village state and shared-space visual updates |

#10 uses the authored map and hotspot manifest from #5. #11 can begin with fixture data and connect to server-authoritative state as backend work becomes available.

**Important:** #10 must implement hotspots and contextual panels over the fixed map. It must not introduce free-form building, terrain editing or movable map objects.

**Exit condition:** Players can explore the authored village and open the correct location interactions on desktop and mobile.

### Wave 3 — Cottage and personal spaces

| Order | Issue | Work |
|---:|---|---|
| 12 | **#12** | Implement inventory and item catalogue |
| 13 | **#13** | Implement cottage preview and decoration placement |

#12 requires the item/anchor definitions and player identity. #13 uses the fixed cottage artwork and anchor manifest. Frontend and backend portions can proceed in parallel against agreed contracts.

**Exit condition:** Players can view owned items and decorate only predefined compatible cottage anchors. Decoration persists and cannot use arbitrary coordinates.

### Wave 4 — Diary, wishes and community

| Order | Issue | Work |
|---:|---|---|
| 14 | **#14** | Implement private diary |
| 15 | **#15** | Implement Wishing Well and visibility controls |
| 16 | **#16** | Implement public feed, reporting, and moderation |

#14 and #15 can proceed in parallel. #16 follows the public wish/content model and moderation contracts from #15.

**Exit condition:** Private diary content stays private; wishes follow explicit visibility settings; only public content appears in the feed; moderation actions are protected and audited.

### Wave 5 — Activities and progression

| Order | Issue | Work |
|---:|---|---|
| 17 | **#17** | Define activities, quests, and reward rules |
| 18 | **#19** | Build activities, quests, and resource UI |
| 19 | **#18** | Implement free activities, quests, and resource ledger |
| 20 | **#20** | Implement shared tree, community milestones, leaderboard, and achievements |

#19 can start with fixtures as soon as #17 is agreed; it does not need to wait for the backend implementation in #18. #20 depends on server-authoritative activity/reward events from #18.

**Exit condition:** Free activities and quests work, rewards are validated by the backend, resource changes are auditable, and leaderboard points come only from approved gameplay events. Paid purchases must award zero leaderboard points.

### Wave 6 — Wallet and POL allocation (separate gated workstream)

| Order | Issue | Work |
|---:|---|---|
| 21 | **#21** | Implement wallet connection and SIWE verification |
| 22 | **#22** | Implement one-time POL allocation workflow |

#22 must not be enabled until wallet ownership verification, participant eligibility, allocation amount/cap, event wallet, signer custody, gas reserve and operational pause/reconciliation procedures are approved.

**Exit condition:** Wallet association is verified securely; allocation is idempotent, queued and auditable; no private keys or seed phrases are collected. The wallet-free core game continues to work if this workstream is disabled.

### Wave 7 — Market and payment fulfillment

| Order | Issue | Work |
|---:|---|---|
| 23 | **#23** | Implement market catalogue, pricing, and purchase quote |
| 24 | **#24** | Implement payment verification and item fulfillment |

#24 depends on an explicit payment-reference architecture decision and successful testing on Polygon Amoy. Do not treat a matching amount/time alone as sufficient proof of a native POL payment.

**Exit condition:** Quotes are server-authoritative, on-chain payments are independently verified, fulfillment is idempotent and paid purchases grant no leaderboard points.

### Wave 8 — Blockchain Observatory

| Order | Issue | Work |
|---:|---|---|
| 25 | **#25** | Build Amoy chain indexer and transaction data service |
| 26 | **#26** | Build Transaction Observatory UI and APIs |

#25 can begin with fixture transactions while the RPC provider is being finalized. #26 can build its UI against fixtures, then connect to the indexer API.

**Exit condition:** The indexer resumes safely from checkpoints, handles duplicate ingestion and exposes privacy-safe transaction data. The UI distinguishes chain confirmation from in-game fulfillment.

### Wave 9 — Admin and optional features

| Order | Issue | Work |
|---:|---|---|
| 27 | **#27** | Implement admin roles, audit logs, and admin shell |
| 28 | **#28** | Implement optional Post Office and Secret Santa |
| 29 | **#29** | Implement optional Kitchen and cottage visiting |

#27 can begin with mock module data but must enforce permissions server-side. #28 and #29 are optional and should not delay the core event experience. Keep each independently feature-gated.

**Exit condition:** Admin permissions and audit trails work; optional features can be disabled independently and do not expose private diary, inventory or identity data.

### Wave 10 — Integration and launch readiness

| Order | Issue | Work |
|---:|---|---|
| 30 | **#30** | Add end-to-end tests for core wallet-free journey |
| 31 | **#31** | Add end-to-end tests for cottage, diary, wishes, and activities |
| 32 | **#32** | Add blockchain allocation and purchase security tests |
| 33 | **#33** | Add Observatory, admin, and privacy tests |
| 34 | **#34** | Complete responsive, accessibility, and performance review |
| 35 | **#35** | Prepare deployment, monitoring, backup, and rollback runbook |
| 36 | **#36** | Run launch-readiness review and enable approved features |

These can be prepared incrementally while features are being implemented. Final sign-off happens after their respective feature issues are integrated.

**Exit condition:** Launch-critical journeys pass, security and privacy checks are complete, responsive/accessibility issues are addressed, operations are documented and only approved features are enabled.

---

## 3. Critical path

The following is the high-level dependency path for the core wallet-free product:

```text
#1 Repository structure
  ├── #2 Shared contracts
  │    ├── #7 Authentication
  │    │    └── #8 Player identity
  │    │         ├── #12 Inventory
  │    │         │    └── #13 Cottage decoration
  │    │         ├── #14 Private diary
  │    │         ├── #15 Wishing Well
  │    │         │    └── #16 Public feed and moderation
  │    │         └── #17 Activity and reward rules
  │    │              ├── #18 Free activities and resource ledger
  │    │              │    └── #20 Shared tree and progression
  │    │              └── #19 Activity UI
  │    └── #3 CI / #4 Design system
  ├── #5 Fixed map and location manifest
  │    ├── #10 Village map UI
  │    └── #11 Shared-space state
  └── #6 Cottage and decoration assets
       ├── #12 Inventory
       └── #13 Cottage decoration
```

Wallet and blockchain path:

```text
#7 Authentication + #2 Contracts
  └── #21 Wallet connection and SIWE
       ├── #22 POL allocation
       └── #23 Market and purchase quote
            └── #24 Payment verification and fulfillment

#2 Contracts + RPC provider decision
  └── #25 Amoy indexer
       └── #26 Observatory UI
```

Admin, QA and launch path:

```text
#27 Admin roles and audit logs
#30 Core wallet-free E2E tests
#31 Cottage/community/gameplay E2E tests
#32 Wallet/payment security tests
#33 Observatory/admin/privacy tests
#34 Responsive/accessibility/performance review
#35 Deployment/operations runbook
                   └── #36 Launch-readiness review
```

The diagrams show major dependencies, not every dependency. The exact dependency list in each GitHub issue remains authoritative.

---

## 4. Contributor execution lanes

Use these lanes to let contributors work in parallel without waiting for every previous issue to finish.

| Lane | Suggested owner from current assignment plan | Main sequence |
|---|---|---|
| Foundation and release coordination | `NiranjanRSoorej06` | #1 → #2 → #3; coordinate #30–#36 |
| Design and village | `ambadi565` | #4, #5, #6 → #9 → #10, #11 → #19 |
| App shell, cottage and community | `KnightFang36` | #9 → #12 → #13; #14 → #15 → #16; #27–#29 |
| Gameplay and blockchain | `moulishvarmajv` | #17 → #18 → #20; #21 → #22; #23 → #24; #25 → #26 |

These are suggested work lanes based on the current proposed ownership split. Coordinate shared files and API contracts before contributors work on the same module.

---

## 5. What must not block the core experience

The following workstreams are separate from the initial wallet-free village journey:

- #21–#24: wallet, POL allocation, market and purchases.
- #25–#26: Transaction Observatory.
- #28–#29: optional social/gameplay modules.

They can be developed in parallel after their contracts and prerequisites are available. Do not delay the first usable experience while waiting for these features.

### First usable product milestone

The first playable milestone should be:

1. College email login.
2. Player identity and session restoration.
3. Open the fixed village map.
4. Explore and interact with configured locations.
5. Enter the assigned cottage.
6. View inventory and decorate predefined anchors when item data is available.
7. Complete a free activity.
8. Save progress and return to the session.

A wallet must not be required for this milestone.

---

## 6. GitHub project management recommendations

- Keep all 36 existing issues; this file changes only the recommended execution order.
- Add dependencies as GitHub issue task lists or blocked-by relationships where supported.
- Use milestones corresponding to the waves above, or group several waves into broader releases.
- Move an issue to **In Progress** only when its dependencies/contracts are clear.
- Move it to **Done** only after acceptance criteria are met and the change is merged.
- Keep optional features visibly separate from launch-critical issues.
- Do not close a parent issue merely because its frontend or backend half is complete.
- Update issue descriptions if an implementation decision changes a contract or dependency.
- Review the critical path at each team sync; unblock parallel work with mocks and fixtures rather than waiting unnecessarily.

---

## 7. Final completion checklist

- [ ] #1–#6 foundation, contracts, design and assets are complete.
- [ ] #7–#11 authentication and fixed village experience are complete.
- [ ] #12–#13 cottage and inventory are complete.
- [ ] #14–#16 diary, wishes and moderation are complete.
- [ ] #17–#20 activities and progression are complete.
- [ ] #21–#24 wallet, allocation and payments are approved, tested and enabled only if selected.
- [ ] #25–#26 Observatory is complete if selected.
- [ ] #27–#29 admin and optional features are complete if selected.
- [ ] #30–#35 QA, accessibility, operations and deployment checks are complete.
- [ ] #36 launch-readiness review is signed off.
- [ ] The wallet-free core journey works independently.
- [ ] The village remains fixed and cottage decoration remains anchor-based.

**Completion rule:** Follow the dependency-aware waves, not just the numeric issue order. Parallelize within each wave, preserve module boundaries, and keep the wallet-free core as the first launch milestone.
