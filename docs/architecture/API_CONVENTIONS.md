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
{"data":{"status":"ok"},"requestId":"req_example_01"}
```

Error:

```json
{"error":{"code":"VALIDATION_ERROR","message":"Request is invalid"},"requestId":"req_example_02"}
```

Every response includes a stable `requestId`; accept a valid caller-supplied `X-Request-ID` or generate one server-side. Error codes are machine-readable and messages are safe to show. Do not include stack traces, secrets or private record values in public error details.

## Pagination and validation

List responses use `{ "items": [], "nextCursor": null }`. Cursors are opaque, server-generated and scoped to the query. Validate all input at the API boundary, reject unknown enum values, and enforce authorization and business rules on the server. A client-provided ID or transaction hash is a lookup hint, never proof of eligibility, payment or fulfillment.

Hotspots use percentage coordinates in the authored map's stable coordinate space and must remain within 0–100. Decoration uses fixed `DecorationAnchor` IDs and server-checked item compatibility; do not add arbitrary world coordinates to player requests.

## Chain and money fields

- Chain data uses integer chain ID `80002` only.
- Amounts are decimal integer strings in wei, never JavaScript floating-point numbers.
- Transaction status describes chain observation; it does not imply game fulfillment.
- Purchase fulfillment is idempotent and server-authoritative.

## Fixtures and validation

`packages/contracts/src/index.ts` defines the first shared types, API envelopes, validation helpers and example fixtures. Add validators and focused tests when adding each domain contract. Do not put real participant data in fixtures.
