import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WalletSetupPanel } from "./WalletSetupPanel.js";

describe("WalletSetupPanel (FB-21)", () => {
  it("communicates wallet optionality, wrong-chain prompt, and zero-seed-phrase safety", () => {
    const html = renderToStaticMarkup(
      <WalletSetupPanel
        status={{
          connected: false,
          verified: false,
          bindingPolicy: "one_wallet_per_player",
          optionalForCoreGame: true,
        }}
        connectedAddress="0x1111111111111111111111111111111111111111"
        connectedChainId={137}
      />,
    );

    expect(html).toContain("without connecting a wallet");
    expect(html).toContain("Switch to Polygon Amoy (80002)");
    expect(html).toContain("Never enter a seed phrase or private key");
  });
});
