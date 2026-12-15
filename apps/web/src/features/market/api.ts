import type {
  AuthoritativePurchaseQuote,
  MarketCatalogueItem,
} from "@frostbound/contracts";
import { requestApi } from "../../lib/api.js";

export interface CatalogueResponse {
  items: readonly MarketCatalogueItem[];
  snowflakeRateWei: string;
  chainId: number;
  pricingNote: string;
}

export async function fetchMarketCatalogue(): Promise<CatalogueResponse> {
  const response = await requestApi<CatalogueResponse>("/v1/catalogue");
  return response.data;
}

export async function requestPurchaseQuote(
  itemId: string,
): Promise<AuthoritativePurchaseQuote> {
  const response = await requestApi<AuthoritativePurchaseQuote>(
    "/v1/purchase-quotes",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemId }),
    },
  );
  return response.data;
}

export async function fetchPurchaseQuote(
  quoteId: string,
): Promise<AuthoritativePurchaseQuote> {
  const response = await requestApi<AuthoritativePurchaseQuote>(
    `/v1/purchase-quotes/${encodeURIComponent(quoteId)}`,
  );
  return response.data;
}
