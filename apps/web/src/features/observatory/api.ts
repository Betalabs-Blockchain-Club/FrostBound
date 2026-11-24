import type {
  NormalizedChainTransaction,
  Page,
  PublicObservatoryTransaction,
} from "@frostbound/contracts";
import { requestApi } from "../../lib/api.js";

export interface ObservatoryDetail {
  hash: string;
  chainId: 80002;
  networkName: string;
  status: NormalizedChainTransaction["status"];
  fulfillmentState: NormalizedChainTransaction["fulfillmentState"];
  blockNumber: number;
  blockTimestamp: string;
  from: string;
  to: string;
  valueWei: string;
  gasUsed: string;
  effectiveGasPriceWei: string;
  gasFeeWei: string;
  purpose: NormalizedChainTransaction["purpose"];
  explorerUrl: string;
  paymentReference?: string;
  itemName?: string;
  relatedOperationId?: string;
}

export async function fetchPublicObservatoryFeed(
  purpose?: string,
): Promise<Page<PublicObservatoryTransaction>> {
  const qs = purpose ? `?purpose=${encodeURIComponent(purpose)}` : "";
  const response = await requestApi<Page<PublicObservatoryTransaction>>(
    `/v1/observatory/feed${qs}`,
  );
  return response.data;
}

export async function fetchMyObservatoryTransactions(
  query?: string,
): Promise<Page<NormalizedChainTransaction>> {
  const qs = query ? `?q=${encodeURIComponent(query)}` : "";
  const response = await requestApi<Page<NormalizedChainTransaction>>(
    `/v1/observatory/me${qs}`,
  );
  return response.data;
}

export async function fetchObservatoryTransactionDetail(
  hash: string,
): Promise<ObservatoryDetail> {
  const response = await requestApi<ObservatoryDetail>(
    `/v1/observatory/transactions/${encodeURIComponent(hash)}`,
  );
  return response.data;
}
