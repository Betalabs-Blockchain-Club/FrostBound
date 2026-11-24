# Integration and release test plan

This plan captures coverage required by issues #30–#34. It is a test plan, not evidence that downstream feature flows have passed. Those features are not present in this repository yet. Turn each scenario into executable browser/API tests when its dependency is integrated; keep production secrets out of test setup.

## Required journeys

| Issue | Scenario | Required assertions | Dependencies | Status |
|---|---|---|---|---|
| #30 | Eligible college email sign-in → onboarding → village → reload → sign-out | Eligibility enforced; exactly one player identity; wallet not required; session restored; sign-out clears session | #7–#10 | Blocked: feature modules absent |
| #31 | Cottage, diary, wishes and activity | Owned item and compatible fixed anchor required; another player cannot read private diary; visibility respected; reward server-authoritative and duplicate-safe; paid actions add no score | #13–#19 | Blocked: feature modules absent |
| #32 | Wallet, allocation and purchase abuse cases | Reject invalid/replayed SIWE; parallel claims allocate once; restart does not blindly rebroadcast; wrong sender/recipient/amount/chain/reference rejected; duplicate fulfillment once; pause/reconciliation safe | #21–#24 | Blocked: wallet modules and Amoy test config absent |
| #33 | Indexer recovery, admin and privacy | Restart from checkpoint/backfill; public transaction projection excludes identity; player denied admin; sensitive admin actions audited | #25–#27 | Blocked: indexer/admin modules absent |
| #34 | Responsive, accessibility and performance | Desktop/mobile destinations; map list alternative; visible logical keyboard focus; reduced motion; no critical overflow/blocker; record measured performance | Core UI | Blocked: core UI absent |

## Test implementation rules

- Use deterministic fixtures and isolated test data; never use participant production records.
- Exercise authorization at the API boundary, including direct API requests that bypass the UI.
- For retries, duplicate requests and worker restarts, assert resulting state and ledger entries, not only HTTP responses.
- Use a local chain/emulator or Amoy test wallet for chain integration. Never expose signer material to browser tests or CI logs.
- Keep purchase and allocation suites disabled unless their dedicated test environment is configured; ordinary CI must still run without secrets.
- Capture viewport, browser, build revision and test result for the accessibility/performance review. Record unresolved blockers rather than calling them passed.

## Exit evidence

For each issue, attach the passing CI run and a short evidence note to the release review. #34 additionally records device/browser coverage, reduced-motion behavior, keyboard path, overflow findings and measured performance. A planned test is not a passing test.
