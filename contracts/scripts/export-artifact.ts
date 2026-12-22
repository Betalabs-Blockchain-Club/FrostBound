/**
 * npm run export:receipt
 *
 * Rewrites receiptArtifact.ts and the Polygonscan standard input from the
 * current build. A test fails if they are out of date.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  ARTIFACT_FILE,
  renderArtifact,
  STANDARD_INPUT_FILE,
} from "./artifactSource.ts";

const { source, standardInput } = await renderArtifact();
mkdirSync(dirname(STANDARD_INPUT_FILE), { recursive: true });
writeFileSync(ARTIFACT_FILE, source);
writeFileSync(STANDARD_INPUT_FILE, standardInput);
console.log("Wrote receiptArtifact.ts and the Polygonscan standard input");
