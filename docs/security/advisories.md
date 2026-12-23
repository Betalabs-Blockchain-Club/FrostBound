# Reviewed npm advisories (production tree)

Last checked 2026-12-21 with `npm audit --omit=dev`. `scripts/audit-gate.mjs`
fails CI on any other high or critical advisory.

| Package | Severity | Why it stays | Reachable? |
|---|---|---|---|
| `zod` < 4.6.6 (memory use on oversized constrained collections) | high | Pinned to 3.x by `hardhat` and `viem`'s `abitype`; 4.x is a major change they have not made. | No: the API never validates request data with zod; `abitype`'s zod entry is not imported. |
| `uuid` < 11.1.1 via `@metamask/utils` via `@openzeppelin/merkle-tree` (missing bounds check when a `buf` is passed) | moderate | An override to uuid 14 did not install cleanly with the nested dependency; retry after `@openzeppelin/merkle-tree` updates. | No: only `v4()` without a buffer is used. |

Fixed this round: `firebase` 12 to 13.5.1 (removed the `@firebase/firestore` and
`@grpc/grpc-js` advisories); earlier `cross-spawn`, `ws`, `websocket-driver`,
`minimatch`. Development-only tooling (hardhat and friends) is not shipped.
