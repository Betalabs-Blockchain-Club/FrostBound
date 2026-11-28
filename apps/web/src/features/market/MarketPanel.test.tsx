import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarketPanel } from "./MarketPanel.js";

describe("MarketPanel (FB-23)", () => {
  it("renders Play Money convention, integer-wei POL formatting, and separates item price from gas", () => {
    const html = renderToStaticMarkup(
      <MarketPanel
        walletVerified
        items={[
          {
            id: "pine_wreath",
            name: "Pine Wreath",
            description: "Evergreen wreath",
            category: "cottage_trim",
            assetId: "item_pine_wreath",
            scope: "cottage",
            compatibleAnchorIds: ["cottage_door_wreath"],
            playMoneyPrice: 3,
            priceWei: "15000000000000000",
            enabled: true,
            leaderboardPoints: 0,
            limitedStock: false,
          },
        ]}
        activeQuote={{
          id: "quote_1",
          playerId: "player_1",
          walletAddress: "0x1111111111111111111111111111111111111111",
          itemId: "pine_wreath",
          playMoneyPrice: 3,
          amountWei: "15000000000000000",
          estimatedGasWei: "1800000000000000",
          recipientAddress: "0x9999999999999999999999999999999999999999",
          chainId: 80002,
          paymentReference: `0x${"a".repeat(64)}`,
          createdAt: "2026-11-24T12:00:00.000Z",
          expiresAt: "2026-11-24T12:05:00.000Z",
          status: "open",
        }}
      />,
    );

    expect(html).toContain("1 Play Money = 0.005 POL");
    expect(html).toContain("0.015 POL");
    expect(html).toContain("Estimated Network Gas (Separate)");
    expect(html).toContain("not the event wallet");
    expect(html).toContain("Leaderboard points: 0");
  });
});
