/**
 * The files the admin page deploys from, and the API checks a deployment
 * against, must be what the Solidity source compiles to now.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { keccak256 } from "viem";
import { artifacts } from "hardhat";
import {
  ARTIFACT_FILE,
  renderArtifact,
  STANDARD_INPUT_FILE,
} from "../scripts/artifactSource.ts";
import { RECEIPT_ARTIFACT } from "@frostbound/contracts/receipt-artifact";

describe("receipt contract artifact", () => {
  it("is exactly what the current source compiles to (npm run export:receipt)", async () => {
    const fresh = await renderArtifact();
    assert.equal(readFileSync(ARTIFACT_FILE, "utf8"), fresh.source);
    assert.equal(
      readFileSync(STANDARD_INPUT_FILE, "utf8"),
      fresh.standardInput,
    );
  });

  it("carries the code hash a deployment must leave on chain", async () => {
    const built = await artifacts.readArtifact("FrostBoundPurchaseReceipt");
    assert.equal(
      RECEIPT_ARTIFACT.runtimeCodeHash,
      keccak256(built.deployedBytecode as `0x${string}`),
    );
    assert.equal(RECEIPT_ARTIFACT.bytecode, built.bytecode);
    assert.equal(RECEIPT_ARTIFACT.compiler, "0.8.28+commit.7893614a");
  });
});
