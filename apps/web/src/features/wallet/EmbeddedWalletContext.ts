import { createContext, useContext } from "react";
import type {
  AuthoritativePurchaseQuote,
  SponsoredPurchaseTransaction,
} from "@frostbound/contracts";

export interface EmbeddedWalletState {
  configured: boolean;
  address: string | null;
  balance: string | null;
  source: "embedded" | "linked" | "existing" | null;
  loading: boolean;
  error: string | null;
  balanceError: string | null;
  sponsorPurchase: (
    intent: SponsoredPurchaseTransaction,
    quote: AuthoritativePurchaseQuote,
  ) => Promise<`0x${string}`>;
}

export const notConfigured: EmbeddedWalletState = {
  configured: false,
  address: null,
  balance: null,
  source: null,
  loading: false,
  error: null,
  balanceError: null,
  sponsorPurchase: async () => {
    throw new Error("Embedded wallet support is not configured");
  },
};

export const EmbeddedWalletContext =
  createContext<EmbeddedWalletState>(notConfigured);

export function useEmbeddedWallet(): EmbeddedWalletState {
  return useContext(EmbeddedWalletContext);
}
