# Shared contracts and API conventions

The TypeScript package `@frostbound/contracts` is the shared boundary for browser and API modules. Import a domain type from that package instead of defining a second shape in a feature. Contract changes that affect multiple modules should be reviewed before dependent work proceeds.

## Privacy boundary

- `Player` is the authenticated player's profile projection. Email, auth UID, wallet association, moderation notes and private content are not part of this contract.
- `PublicPlayer` contains only fields explicitly suitable for public display. Never serialize a private player record and hide fields in the UI.
- Diary and private-wish content do not belong in public profiles, public feeds or chain transaction projections.
- Server authorization controls access. TypeScript types are not an authorization mechanism.

## API envelope

Success:

```json
{ "data": { "status": "ok" }, "requestId": "req_example_01" }
```

Error:

```json
{
  "error": { "code": "VALIDATION_ERROR", "message": "Request is invalid" },
  "requestId": "req_example_02"
}
```

Every response includes a stable `requestId`; accept a valid caller-supplied `X-Request-ID` or generate one server-side. Error codes are machine-readable and messages are safe to show. Do not include stack traces, secrets or private record values in public error details.

## Pagination and validation

List responses use `{ "items": [], "nextCursor": null }`. Cursors are opaque, server-generated and scoped to the query. Validate all input at the API boundary, reject unknown enum values, and enforce authorization and business rules on the server. A client-provided ID or transaction hash is a lookup hint, never proof of eligibility, payment or fulfillment.

Hotspots use percentage coordinates in the authored map's stable coordinate space and must remain within 0–100. Decoration uses fixed `DecorationAnchor` IDs and server-checked item compatibility; do not add arbitrary world coordinates to player requests.

## Village, inventory and player spaces

- `GET /v1/village/state` is a public, read-only projection of the enabled
  locations in `VILLAGE_MAP_MANIFEST`. Visual-state IDs come from approved
  progression milestones; clients cannot write map or visual state.
- `GET /v1/item-catalogue` returns stable item IDs, categories, asset IDs,
  availability and compatible anchor IDs. `GET /v1/inventory` requires an
  eligible session and derives owned items from server-side grants. There is
  no client ownership/grant endpoint.
- `GET /v1/me/cottage` and
  `PUT /v1/me/cottage/anchors/:anchorId` are scoped to the authenticated
  player. A placement request contains only `{ "itemId": "<id>" }` or
  `{ "itemId": null }`; the server checks ownership, item category and the
  fixed cottage anchor manifest.
- Diary routes are `GET|POST /v1/diary/entries`,
  `PATCH|DELETE /v1/diary/entries/:entryId`. They always resolve the owner
  from the authenticated session; private entry data is never added to public
  projections or feeds.
- `POST /v1/wishes` accepts only `content` and a validated visibility:
  `private`, `public` or `anonymous_public`. `GET /v1/wishes` returns public
  wishes only; `GET /v1/wishes/mine` is owner-scoped. Anonymous-public
  projections omit the player ID. The server applies per-player rate,
  duplicate and content-length checks.
- Player profiles and game state use Neon PostgreSQL repositories. Diary
  queries and mutations are scoped by the authenticated player ID; private
  wish content is excluded from public projections, and moderation visibility
  is stored with the wish so hidden content stays hidden after a restart.
- Currency changes are written with balance rows, ledger entries and
  idempotency records in one transaction. Purchase fulfillment persists the
  verified purchase, inventory grant, payment reference and audit event in one
  transaction. The database enforces unique operation, quote, transaction and
  grant identifiers.
- Runtime uses `DATABASE_URL_POOLED`; the migration runner uses the direct
  `DATABASE_URL`. Database credentials remain server-only.

## Chain and money fields

- Chain data uses integer chain ID `80002` only.
- Amounts are decimal integer strings in wei, never JavaScript floating-point numbers.
- Transaction status describes chain observation; it does not imply game fulfillment.
- Purchase fulfillment is idempotent and server-authoritative.

## Community, moderation and optional features

- `GET /v1/community/feed` includes explicitly public wishes only.
  `POST /v1/community/wishes/:wishId/reactions` is idempotent per player and
  `POST /v1/community/reports` is rate-limited. Moderators may hide or dismiss
  public-wish reports; private diary content is not included in this queue.
- Staff roles are accepted only from verified Firebase custom claims. The
  development session resolver does not grant staff roles. Admin context and
  audit routes require server-side staff authorization; audit events record the
  actor, action, target, reason and timestamp.
- `GET /v1/features` exposes event feature flags. Post Office, Secret Santa,
  Kitchen, cottage visiting, purchases, distribution and live chain indexing
  default off. Routes enforce their own flags; hiding a navigation link is not
  authorization.
- Post Office messages and blocks are private and owner-scoped. Message reports
  enter moderation only after the recipient reports them. Secret Santa returns
  the signed-in player's assignment only. Kitchen contributions debit a fixed
  free resource on the server. Cottage visits return the public player
  projection and fixed cottage anchors only.
- When purchases or POL distribution are disabled, quote/submission and claim
  requests fail closed with a service-unavailable response. Existing purchase
  history and administrative reconciliation remain available for review.
- Community reactions/reports, general admin audit records, Post Office and
  Kitchen state remain process-local. Their feature flags stay off by default
  until those stores have durable repositories and retention policies.

## Local observability and release gates

- Local development seeds deterministic Observatory fixtures when no indexer
  is injected. This is sample data, not evidence of live Amoy connectivity.
- `PURCHASES_ENABLED`, `DISTRIBUTION_WORKER_ENABLED` and
  `CHAIN_INDEXER_ENABLED` remain false until their deployment, organizer,
  signer and provider gates have documented evidence.

## Fixtures and validation

`packages/contracts/src/index.ts` defines the first shared types, API envelopes, validation helpers and example fixtures. Add validators and focused tests when adding each domain contract. Do not put real participant data in fixtures.
