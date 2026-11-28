import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  observatoryFixtures,
  toPublicObservatoryTransaction,
} from "@frostbound/contracts";
import { ObservatoryPanel } from "./ObservatoryPanel.js";

describe("ObservatoryPanel (FB-26)", () => {
  it("supports loading, empty, and error states", () => {
    const loadingHtml = renderToStaticMarkup(
      <ObservatoryPanel publicFeed={[]} myTransactions={[]} loading />,
    );
    expect(loadingHtml).toContain("Loading Polygon Amoy transactions");

    const errorHtml = renderToStaticMarkup(
      <ObservatoryPanel
        publicFeed={[]}
        myTransactions={[]}
        error="RPC lag detected"
      />,
    );
    expect(errorHtml).toContain("RPC lag detected");

    const emptyHtml = renderToStaticMarkup(
      <ObservatoryPanel publicFeed={[]} myTransactions={[]} />,
    );
    expect(emptyHtml).toContain("No public chain events indexed yet");
  });

  it("separates chain confirmation from game fulfillment and renders PolygonScan Amoy links", () => {
    const sample = observatoryFixtures[1]!;
    const html = renderToStaticMarkup(
      <ObservatoryPanel
        publicFeed={observatoryFixtures.map(toPublicObservatoryTransaction)}
        myTransactions={[sample]}
        selectedDetail={{
          hash: sample.hash,
          chainId: 80002,
          networkName: "Polygon Amoy Testnet",
          status: sample.status,
          fulfillmentState: sample.fulfillmentState,
          blockNumber: sample.blockNumber,
          blockTimestamp: sample.blockTimestamp,
          from: sample.from,
          to: sample.to,
          valueWei: sample.valueWei,
          gasUsed: sample.gasUsed,
          effectiveGasPriceWei: sample.effectiveGasPriceWei,
          gasFeeWei: sample.gasFeeWei,
          purpose: sample.purpose,
          explorerUrl: sample.explorerUrl,
          itemName: "Pine Wreath",
        }}
      />,
    );

    expect(html).toContain("Chain: confirmed");
    expect(html).toContain("Game: fulfilled");
    expect(html).toContain("https://amoy.polygonscan.com/tx/");
    expect(html).toContain("Transaction Detail");
    expect(html).toContain("52400 gas");
  });
});
