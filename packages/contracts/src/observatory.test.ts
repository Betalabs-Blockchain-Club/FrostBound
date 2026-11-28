import { describe, expect, it } from "vitest";
import {
  buildAmoyExplorerUrl,
  calculateGasFeeWei,
  observatoryFixtures,
  toPublicObservatoryTransaction,
} from "./observatory.js";

describe("observatory & indexer contracts (FB-25)", () => {
  it("calculates gas fees in exact integer wei and builds Polygon Amoy explorer links", () => {
    expect(calculateGasFeeWei("21000", "30000000000")).toBe("630000000000000");
    expect(buildAmoyExplorerUrl(`0x${"A".repeat(64)}`)).toBe(
      `https://amoy.polygonscan.com/tx/0x${"a".repeat(64)}`,
    );
  });

  it("strips private playerId and item associations from public observatory projections", () => {
    const publicTx = toPublicObservatoryTransaction(observatoryFixtures[0]!);
    expect("playerId" in publicTx).toBe(false);
    expect("relatedOperationId" in publicTx).toBe(false);
    expect(publicTx.explorerUrl).toContain("amoy.polygonscan.com");
  });
});
