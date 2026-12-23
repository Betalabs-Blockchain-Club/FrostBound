import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  type OnChainReceipt,
  type PurchaseHistoryEntry,
} from "@frostbound/contracts";
import { PurchaseSummary } from "../checkout/confirmPurchase.js";
import { PurchaseList } from "./PurchaseHistoryScreen.js";

const hash = `0x${"a".repeat(64)}`;
const receipt: OnChainReceipt = {
  receiptId: `0x${"1".repeat(64)}`,
  status: "confirmed",
  transactionHash: hash,
  transactionUrl: `https://amoy.polygonscan.com/tx/${hash}`,
  contractAddress: `0x${"c".repeat(40)}`,
  contractUrl: `https://amoy.polygonscan.com/address/0x${"c".repeat(40)}`,
  blockNumber: 7,
  logIndex: 3,
  confirmedAt: "2026-12-14T10:00:00.000Z",
  event: {
    name: "PurchaseRecorded",
    purchaseId: `0x${"1".repeat(64)}`,
    refundId: null,
    playerReference: `0x${"2".repeat(64)}`,
    itemReference: `0x${"3".repeat(64)}`,
    snowflakes: 40,
    at: 1797206400,
    schemaVersion: 1,
  },
};
const entry = (
  value: OnChainReceipt | null,
  extra: Partial<PurchaseHistoryEntry> = {},
): PurchaseHistoryEntry => ({
  id: "p1",
  itemId: "warm_lantern",
  itemName: "Warm Lantern",
  snowflakes: 40,
  purchasedAt: "2026-12-14T09:59:00.000Z",
  receipt: value,
  refund: null,
  ...extra,
});
const render = (e: PurchaseHistoryEntry) =>
  renderToStaticMarkup(
    <PurchaseList entries={[e]} verify={() => new Promise(() => {})} />,
  );

describe("purchase history", () => {
  it("shows a confirmed receipt with links and its event", () => {
    const html = render(entry(receipt));
    expect(html).toContain("Warm Lantern");
    expect(html).toContain("40 ❄");
    expect(html).toContain("Confirmed");
    expect(html).toContain(`href="https://amoy.polygonscan.com/tx/${hash}"`);
    expect(html).toContain('rel="noreferrer noopener"');
    expect(html).toContain("PurchaseRecorded");
    expect(html).toContain("Verify on chain");
    expect(html).toContain("<img");
  });

  it("never calls a waiting or failed receipt confirmed", () => {
    for (const status of ["pending", "failed"] as const) {
      const html = render(
        entry({
          ...receipt,
          status,
          blockNumber: null,
          confirmedAt: null,
          transactionHash: null,
          transactionUrl: null,
        }),
      );
      expect(html).not.toContain("Confirmed");
      expect(html).not.toContain("Verify on chain");
      expect(html).toContain("Your Snowflake purchase went through");
      expect(html).toContain("Not sent yet");
    }
  });

  it("is plain about old purchases, and shows a refund under its own", () => {
    expect(render(entry(null))).toContain("Not recorded");
    const html = render(
      entry(receipt, {
        refund: {
          snowflakes: 40,
          refundedAt: "2026-12-14T11:00:00.000Z",
          receipt: {
            ...receipt,
            status: "pending",
            event: {
              ...receipt.event,
              name: "PurchaseRefunded",
              refundId: `0x${"4".repeat(64)}`,
              itemReference: null,
            },
          },
        },
      }),
    );
    expect(html).toContain("Refund receipt");
    expect(html).toContain("snowflakesRefunded");
    // The refund of 40 ❄ gets its own illustrative equivalent.
    expect(html).toContain("≈ 0.00040 POL");
  });

  it("shows each purchase's illustrative POL equivalent with its label", () => {
    const html = render(entry(null));
    expect(html).toMatch(/≈ 0\.\d{5} POL/);
    expect(html).toContain(
      'title="Illustrative POL equivalent — not actual payment."',
    );
  });
});

describe("purchase popup with receipts on", () => {
  it("says a public receipt is recorded and the player pays in Snowflakes only", () => {
    const html = renderToStaticMarkup(
      <PurchaseSummary
        preview={{
          items: [{ id: "a", name: "Lantern", price: 4 }],
          total: 4,
          balance: 10,
          remaining: 6,
          onChainReceipt: true,
        }}
      />,
    );
    expect(html).toContain("public receipt");
    expect(html).toContain("You pay in Snowflakes only");
    expect(html).toContain("Pending");
    expect(html).not.toContain("Blockchain checkout is unavailable");
    expect(html).not.toContain("None (no transaction)");
  });
});
