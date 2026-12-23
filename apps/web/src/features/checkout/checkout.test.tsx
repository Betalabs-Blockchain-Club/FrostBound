import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PurchaseSummary } from "./confirmPurchase.js";

const base = {
  items: [{ id: "a", name: "Lantern", price: 4 }],
  total: 4,
  balance: 10,
  remaining: 6,
};

describe("purchase confirmation", () => {
  it("prices in Snowflakes only, with no POL, wallet or treasury", () => {
    const html = renderToStaticMarkup(
      <PurchaseSummary preview={{ ...base, onChainReceipt: false }} />,
    );
    expect(html).toContain("4 ❄");
    expect(html).toContain("6 ❄");
    expect(html).not.toMatch(/wallet|treasury|Blockchain checkout/i);
    expect(html).not.toContain("Public receipt");
  });

  it("shows the playful POL equivalent, labelled as not a payment", () => {
    const html = renderToStaticMarkup(
      <PurchaseSummary
        preview={{ ...base, total: 30, onChainReceipt: false }}
      />,
    );
    expect(html).toContain("Illustrative POL equivalent — not actual payment.");
    expect(html).toContain("≈ 0.00030 POL");
    // Prices, balance and what is left are unchanged by it.
    expect(html).toContain("−30 ❄");
    expect(html).toContain("10 ❄");
    expect(html).toContain("6 ❄");
  });
});
