# Launch readiness review — issues #36

**Release:** <event/release name>  
**Review date:** <YYYY-MM-DD>  
**Reviewers:** <product, engineering, operations, privacy/moderation>  
**Decision:** Not reviewed

Do not change this decision to approved until every gate for each enabled feature has evidence and an accountable reviewer. Unresolved organizer decisions remain open; proposed values are not approval.

## Feature selection

| Feature                                | Enabled for this release? | Acceptance evidence                                                                  | Owner | Review  |
| -------------------------------------- | ------------------------: | ------------------------------------------------------------------------------------ | ----- | ------- |
| College email identity and eligibility |                        No | Test run / allowlist review                                                          |       | Pending |
| Fixed village and free activities      |                        No | Core journey E2E                                                                     |       | Pending |
| Diary, wishes and moderation           |                        No | Privacy/moderation tests                                                             |       | Pending |
| Wallet ownership and embedded wallets  |                        No | SIWE/JWT/JWKS security tests, existing-wallet reuse, Amoy-only chain and POL display |       | Pending |
| POL allocation                         |                        No | Amount/cap approval, signer and pause rehearsal                                      |       | Pending |
| Purchases                              |                        No | Amoy payment-reference and fulfillment evidence                                      |       | Pending |
| Observatory                            |                        No | Indexer recovery and privacy projection evidence                                     |       | Pending |
| Optional social modules                |                        No | Separate acceptance and moderation review                                            |       | Pending |

## Mandatory launch gates

- [ ] Enabled features meet their issue acceptance criteria; attach CI evidence.
- [ ] Disabled/optional modules are hidden or clearly unavailable, not represented as active.
- [ ] Eligibility policy, allowlist import and duplicate-account policy reviewed.
- [ ] Admin identities and least-privilege roles reviewed.
- [ ] For receipts: contract deployed from the admin Chain page, ten-receipt batch published and confirmed on Amoy, and the pseudonym secret backed up.
- [ ] Privacy, retention, public visibility and moderation/escalation procedures published.
- [ ] Monitoring alerts, support contact, backup restore evidence, rollback rehearsal and incident runbook ready.
- [ ] Responsive, keyboard, reduced-motion and map-list accessibility review complete.
- [ ] No secrets or participant private data exposed in source, build artifacts, logs or public transaction projections.

## Decision record

**Approved features:** <list>  
**Explicitly disabled features:** <list>  
**Open blockers / owner / due date:** <list or none>  
**Approver names and timestamps:** <record>

Any material change to signer, chain config, payment flow, eligibility, privacy handling or enabled feature set requires a fresh review.
