import {
  toPublicObservatoryTransaction,
  type ChainTransaction,
  type NormalizedChainTransaction,
  type Page,
  type PlayerId,
  type PublicObservatoryTransaction,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import type { ChainIndexerService } from "../chain-indexer/service.js";

export interface ObservatoryQueryOptions {
  purpose?: ChainTransaction["purpose"] | undefined;
  status?: ChainTransaction["status"] | undefined;
  query?: string | undefined;
  limit?: number | undefined;
  cursor?: string | undefined;
}

export interface ObservatoryTransactionDetail {
  hash: string;
  chainId: 80002;
  networkName: "Polygon Amoy Testnet";
  status: ChainTransaction["status"];
  fulfillmentState: NormalizedChainTransaction["fulfillmentState"];
  blockNumber: number;
  blockTimestamp: string;
  from: string;
  to: string;
  valueWei: string;
  gasUsed: string;
  effectiveGasPriceWei: string;
  gasFeeWei: string;
  purpose: ChainTransaction["purpose"];
  explorerUrl: string;
  paymentReference?: string;
  itemName?: string;
  relatedOperationId?: string;
}

function paginate<T>(
  items: readonly T[],
  limit = 25,
  cursor?: string,
): Page<T> {
  const start = cursor ? Math.max(0, Number(cursor) || 0) : 0;
  const bounded = Math.min(Math.max(1, limit), 100);
  const sliced = items.slice(start, start + bounded);
  const nextIndex = start + sliced.length;
  return {
    items: sliced,
    nextCursor: nextIndex < items.length ? String(nextIndex) : null,
  };
}

export class ObservatoryService {
  constructor(private readonly indexer: ChainIndexerService) {}

  getPublicFeed(
    options: ObservatoryQueryOptions = {},
  ): Page<PublicObservatoryTransaction> {
    let items = this.indexer.store.listTransactions();
    if (options.purpose) {
      items = items.filter((tx) => tx.purpose === options.purpose);
    }
    if (options.status) {
      items = items.filter((tx) => tx.status === options.status);
    }
    const projected = items.map(toPublicObservatoryTransaction);
    return paginate(projected, options.limit, options.cursor);
  }

  getPersonalTransactions(
    playerId: PlayerId,
    options: ObservatoryQueryOptions = {},
  ): Page<NormalizedChainTransaction> {
    let items = this.indexer.store
      .listTransactions()
      .filter((tx) => tx.playerId === playerId);

    if (options.purpose) {
      items = items.filter((tx) => tx.purpose === options.purpose);
    }
    if (options.status) {
      items = items.filter((tx) => tx.status === options.status);
    }
    if (options.query) {
      const q = options.query.trim().toLowerCase();
      items = items.filter(
        (tx) =>
          tx.hash.toLowerCase().includes(q) ||
          (tx.itemName ?? "").toLowerCase().includes(q) ||
          (tx.paymentReference ?? "").toLowerCase().includes(q),
      );
    }
    return paginate(items, options.limit, options.cursor);
  }

  getTransactionDetail(
    hash: string,
    requesterPlayerId?: PlayerId,
  ): ObservatoryTransactionDetail {
    const tx = this.indexer.store.getTransaction(hash);
    if (!tx) {
      throw new ApiRouteError(
        404,
        "TRANSACTION_NOT_FOUND",
        `Transaction ${hash} has not been indexed`,
      );
    }

    const isOwner = Boolean(
      requesterPlayerId && tx.playerId && tx.playerId === requesterPlayerId,
    );

    return {
      hash: tx.hash,
      chainId: tx.chainId,
      networkName: "Polygon Amoy Testnet",
      status: tx.status,
      fulfillmentState: tx.fulfillmentState,
      blockNumber: tx.blockNumber,
      blockTimestamp: tx.blockTimestamp,
      from: tx.from,
      to: tx.to,
      valueWei: tx.valueWei,
      gasUsed: tx.gasUsed,
      effectiveGasPriceWei: tx.effectiveGasPriceWei,
      gasFeeWei: tx.gasFeeWei,
      purpose: tx.purpose,
      explorerUrl: tx.explorerUrl,
      ...(tx.paymentReference ? { paymentReference: tx.paymentReference } : {}),
      ...(isOwner && tx.itemName ? { itemName: tx.itemName } : {}),
      ...(isOwner && tx.relatedOperationId
        ? { relatedOperationId: tx.relatedOperationId }
        : {}),
    };
  }
}
