/**
 * Grants 1,000 test Snowflakes to two accounts through the ledger.
 *
 *   npm run db:grant-test-snowflakes            dry run: changes nothing
 *   npm run db:grant-test-snowflakes -- --apply performs the grants
 *
 * Reads DATABASE_URL from the environment and never prints it. Both players
 * must already exist (signed in once) and be eligible; otherwise nothing is
 * granted. Running --apply twice grants once: each account has its own
 * idempotency key.
 */
import pg from "pg";
import {
  applyGrants,
  GRANT_AMOUNT,
  GRANT_REASON,
  GrantRefused,
  planGrants,
  type GrantPlan,
  type GrantTarget,
} from "../src/modules/activities/manualGrant.js";

const TARGETS: GrantTarget[] = [
  {
    label: "admin",
    email: "admin@iiitkottayam.ac.in",
    idempotencyKey: "manual-test-grant-2026-12-admin-v1",
  },
  {
    label: "player",
    email: "player@iiitkottayam.ac.in",
    idempotencyKey: "manual-test-grant-2026-12-player-v1",
  },
];

const show = (plans: GrantPlan[]) => {
  for (const p of plans)
    console.log(
      `${p.label.padEnd(7)} ${p.email}\n        ` +
        (p.problem
          ? `PROBLEM: ${p.problem}`
          : `current ${p.currentBalance}  ->  proposed ${p.proposedBalance}` +
            (p.alreadyGranted
              ? "  (already granted, would change nothing)"
              : "")),
    );
};

const url = process.env.DATABASE_URL?.trim();
if (!url) {
  console.error("DATABASE_URL is not set.");
  process.exit(2);
}
const apply = process.argv.includes("--apply");
const pool = new pg.Pool({ connectionString: url, max: 2 });
try {
  console.log(
    `${apply ? "APPLY" : "DRY RUN"}: ${GRANT_AMOUNT} Snowflakes each, reason "${GRANT_REASON}", source admin_adjustment\n`,
  );
  if (!apply) {
    const plans = await planGrants(pool, TARGETS);
    show(plans);
    console.log(
      plans.some((p) => p.problem)
        ? "\nDry run: --apply would be refused until the problems above are fixed."
        : "\nDry run: nothing changed. Add --apply to grant.",
    );
  } else {
    const { before, after } = await applyGrants(pool, TARGETS);
    console.log("before:");
    show(before);
    console.log("\nafter:");
    show(after);
    console.log("\nDone. Restart the API so it reloads balances.");
  }
} catch (error) {
  console.error(
    error instanceof GrantRefused
      ? error.message
      : "Failed: " + ((error as { code?: string }).code ?? "see error"),
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
