/**
 * Staging database tools. See docs/production/STAGING_DATABASE_PLAN.md.
 *
 *   npm run db:staging:verify  --workspace @frostbound/api
 *   npm run db:staging:migrate --workspace @frostbound/api
 *   npm run db:staging:seed    --workspace @frostbound/api -- --players 100 --santa 40
 *   npm run db:staging:reset   --workspace @frostbound/api -- --i-understand-this-drops-staging
 *
 * It reads only STAGING_* variables from the process environment. It never
 * loads the root .env, never reads DATABASE_URL for a connection, and prints
 * no connection string.
 */
import pg from "pg";
import {
  assessIdentity,
  assessTarget,
  readIdentity,
  StagingGuardError,
  type StagingOperation,
} from "../src/db/staging/guard.js";
import { seedBaseline, seedSynthetic } from "../src/db/staging/fixtures.js";
import { migrate, resetSchema, verify } from "../src/db/staging/operations.js";

const [command, ...args] = process.argv.slice(2);
const operations: StagingOperation[] = ["verify", "migrate", "seed", "reset"];

function flag(name: string): string | undefined {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
}

async function main(): Promise<number> {
  if (!operations.includes(command as StagingOperation)) {
    console.error(`Usage: staging <${operations.join("|")}>`);
    return 2;
  }
  const operation = command as StagingOperation;
  const target = assessTarget(process.env, operation, {
    confirmReset: args.includes("--i-understand-this-drops-staging"),
  });
  const client = new pg.Client({
    connectionString: process.env.STAGING_DATABASE_URL,
    connectionTimeoutMillis: 15_000,
    statement_timeout: 120_000,
    application_name: "frostbound-staging-tool",
  });
  await client.connect();
  try {
    // Identity is checked on the live connection before anything is written.
    if (operation === "verify") await client.query("BEGIN READ ONLY");
    assessIdentity(await readIdentity(client), operation, process.env);
    console.log(`Target accepted: database ${target.database} (${operation})`);

    if (operation === "migrate") {
      const applied = await migrate(client);
      console.log(
        applied.length ? `Applied ${applied.join(", ")}` : "Nothing to apply",
      );
    } else if (operation === "seed") {
      await seedBaseline(client);
      const done = await seedSynthetic(client, {
        players: Number(flag("players") ?? 50),
        santaRegistrations: Number(flag("santa") ?? 20),
      });
      console.log(
        `Seeded ${done.players} synthetic players, ${done.registrations} Secret Santa registrations`,
      );
    } else if (operation === "reset") {
      await resetSchema(client);
      console.log("Schema dropped. Run db:staging:migrate to rebuild it.");
    } else {
      const checks = await verify(client);
      for (const check of checks)
        console.log(
          `${check.ok ? "PASS" : "FAIL"}  ${check.name}${check.detail ? ` (${check.detail})` : ""}`,
        );
      const failed = checks.filter((c) => !c.ok).length;
      console.log(`${checks.length - failed}/${checks.length} checks passed`);
      return failed ? 1 : 0;
    }
    return 0;
  } finally {
    if (operation === "verify")
      await client.query("ROLLBACK").catch(() => undefined);
    await client.end();
  }
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    if (error instanceof StagingGuardError)
      console.error(`REFUSED:\n - ${error.reasons.join("\n - ")}`);
    else
      console.error(
        `Staging tool failed: ${error instanceof Error ? error.message : "unknown error"}`,
      );
    process.exit(1);
  },
);
