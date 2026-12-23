/**
 * Grants the `admin` role to one address listed in AUTH_ADMIN_EMAILS.
 *
 *   node --env-file=../../.env --import tsx scripts/grant-admin.ts <email>          (dry run)
 *   node --env-file=../../.env --import tsx scripts/grant-admin.ts <email> --apply  (sets the claim)
 *
 * Needs Firebase Admin credentials from the environment
 * (GOOGLE_APPLICATION_CREDENTIALS or gcloud application-default login); the
 * script never prints, stores or accepts them as arguments. The person must
 * have signed in with Google once, and must sign in again afterwards so the
 * new claim reaches their token.
 */
import { appendFileSync } from "node:fs";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { provisionAdmin } from "../src/auth/provisioning.js";

const [email, ...flags] = process.argv.slice(2);
const projectId = process.env.AUTH_FIREBASE_PROJECT_ID?.trim();
const allowed = (process.env.AUTH_ADMIN_EMAILS ?? "")
  .split(",")
  .map((e) => e.trim())
  .filter(Boolean);
if (!email || !projectId || allowed.length === 0) {
  console.error(
    "Usage: grant-admin.ts <email> [--apply] [--audit-file path]\n" +
      "Needs AUTH_FIREBASE_PROJECT_ID and AUTH_ADMIN_EMAILS in the environment.",
  );
  process.exit(2);
}
const auditFlag = flags.indexOf("--audit-file");
const auditFile = auditFlag >= 0 ? flags[auditFlag + 1] : undefined;

const app =
  getApps().find((a) => a.name === "grant-admin") ??
  initializeApp({ projectId }, "grant-admin");
try {
  const result = await provisionAdmin({
    auth: getAuth(app),
    email,
    allowedAdminEmails: allowed,
    apply: flags.includes("--apply"),
  });
  const line = JSON.stringify(result.audit);
  console.log(line);
  if (auditFile && result.audit.applied) appendFileSync(auditFile, `${line}\n`);
  console.log(
    result.alreadyAdmin
      ? "Already an admin. Nothing changed."
      : result.applied
        ? "Admin claim set. Sign out and in again to receive it."
        : "Dry run: nothing changed. Add --apply to set the claim.",
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : "Failed");
  process.exit(1);
}
