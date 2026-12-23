// Fails the build on any high or critical advisory in the production tree,
// except the ones listed below. Each is reviewed in docs/security/advisories.md
// and is only here while it cannot be reached. Remove an entry when it is fixed.
import { execFileSync } from "node:child_process";

const REVIEWED = new Map([
  ["zod", "pulled in by viem's abitype and hardhat; never given untrusted input"],
]);

let raw;
try {
  raw = execFileSync("npm", ["audit", "--omit=dev", "--json"], { encoding: "utf8", maxBuffer: 64e6 });
} catch (error) {
  raw = error.stdout; // npm audit exits non-zero when it finds something
}
const { vulnerabilities = {} } = JSON.parse(raw);
const blocking = Object.entries(vulnerabilities).filter(
  ([name, v]) => ["high", "critical"].includes(v.severity) && !REVIEWED.has(name),
);
for (const [name, v] of blocking) console.error(`${v.severity.toUpperCase()}: ${name}`);
if (blocking.length) process.exit(1);
console.log(`No unreviewed high or critical advisories (${REVIEWED.size} reviewed exception(s)).`);
