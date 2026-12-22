/** What players and admins may read about purchase receipts. */
import type { Pool } from "pg";
import {
  AMOY_EXPLORER as EXPLORER,
  MAX_RECEIPTS_PER_TRANSACTION,
  POLYGON_AMOY_CHAIN_ID,
  type ChainOverview,
  type OnChainReceipt,
  type PendingReceipt,
  type PublishedTransaction,
  type PurchaseHistory,
  type ReceiptVerification,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import { decodeEvents, eventMatches, type ReceiptChain } from "./chain.js";
import type { ReceiptPublishing } from "./publishing.js";
import type { ReceiptPublisher } from "./publisher.js";
import {
  receiptColumns,
  ReceiptStore,
  toReceipt,
  type ReceiptRow,
  type TransactionRow,
} from "./store.js";

export class ReceiptService {
  private readonly store: ReceiptStore | undefined;

  constructor(
    private readonly options: {
      pool: Pool | undefined;
      /** False leaves the receipts table alone: it may not exist. */
      enabled: boolean;
      chain?: ReceiptChain | undefined;
      publishing?: ReceiptPublishing | undefined;
      publisher?: ReceiptPublisher | undefined;
      /** Account 2's configured address, even when its key is not loaded. */
      publisherAddress?: string | undefined;
      adminAddress?: string | undefined;
      publisherState?: "running" | "switched_off" | "recording_off" | undefined;
      minConfirmations: number;
      nameOf: (itemId: string) => string;
      now?: () => Date;
    },
  ) {
    this.store =
      options.pool && options.enabled
        ? new ReceiptStore(options.pool)
        : undefined;
  }

  /** True only when purchases are being recorded (PURCHASE_RECEIPTS_ENABLED). */
  get recording(): boolean {
    return Boolean(this.store);
  }

  /** Fails fast if receipts are on but the migration has not been run. */
  async initialize(): Promise<void> {
    if (this.store)
      await this.options.pool!.query("SELECT 1 FROM purchase_receipts LIMIT 0");
  }

  private view(row: ReceiptRow): OnChainReceipt {
    const contract = row.contractAddress;
    const refund = row.kind === "refund";
    return {
      receiptId: row.id,
      // Pending until the chain has shown the event with every confirmation.
      status: row.status === "confirmed" ? "confirmed" : "pending",
      transactionHash: row.transactionHash,
      transactionUrl: row.transactionHash
        ? `${EXPLORER}/tx/${row.transactionHash}`
        : null,
      contractAddress: contract,
      contractUrl: contract ? `${EXPLORER}/address/${contract}` : null,
      blockNumber: row.status === "confirmed" ? row.blockNumber : null,
      logIndex: row.status === "confirmed" ? row.logIndex : null,
      confirmedAt: row.confirmedAt?.toISOString() ?? null,
      event: {
        name: refund ? "PurchaseRefunded" : "PurchaseRecorded",
        purchaseId: refund ? row.parentId! : row.id,
        refundId: refund ? row.id : null,
        playerReference: row.playerReference,
        itemReference: refund ? null : row.itemReference,
        snowflakes: row.snowflakes,
        at: Math.floor(row.occurredAt.getTime() / 1000),
        schemaVersion: row.schemaVersion,
      },
    };
  }

  async history(playerId: string): Promise<PurchaseHistory> {
    const result: PurchaseHistory = {
      enabled: Boolean(this.store),
      chainId: POLYGON_AMOY_CHAIN_ID,
      entries: [],
    };
    if (!this.options.pool) return result;
    const receipts = Boolean(this.store);
    const { rows } = await this.options.pool.query(
      `SELECT p.source_purchase_id, p.item_id, p.snowflake_price, p.created_at,
              f.amount AS refunded, f.created_at AS refunded_at
              ${receipts ? `, ${receiptColumns("r", "r_")}, ${receiptColumns("x", "x_")}` : ""}
       FROM cottage_decoration_purchases p
       LEFT JOIN purchase_refunds f USING (source_purchase_id)
       ${
         receipts
           ? `LEFT JOIN purchase_receipts r
                ON r.kind = 'purchase' AND r.source_purchase_id = p.source_purchase_id
              LEFT JOIN purchase_receipts x
                ON x.kind = 'refund' AND x.source_purchase_id = p.source_purchase_id`
           : ""
       }
       WHERE p.player_id = $1
       ORDER BY p.created_at DESC
       LIMIT 200`,
      [playerId],
    );
    result.entries = rows.map((row) => ({
      id: row.source_purchase_id,
      itemId: row.item_id,
      itemName: this.options.nameOf(row.item_id),
      snowflakes: row.snowflake_price,
      purchasedAt: row.created_at.toISOString(),
      receipt: row.r_id ? this.view(toReceipt(row, "r_")) : null,
      refund: row.refunded_at
        ? {
            snowflakes: row.refunded,
            refundedAt: row.refunded_at.toISOString(),
            receipt: row.x_id ? this.view(toReceipt(row, "x_")) : null,
          }
        : null,
    }));
    return result;
  }

  /** Reads the transaction from the chain again, for its owner. */
  async verify(
    playerId: string,
    receiptId: string,
  ): Promise<ReceiptVerification> {
    const row = await this.store?.get(receiptId);
    if (!row || row.playerId !== playerId)
      throw new ApiRouteError(404, "RECEIPT_NOT_FOUND", "No such receipt");
    const answer = (verified: boolean, message: string) => ({
      verified,
      message,
      checkedAt: (this.options.now?.() ?? new Date()).toISOString(),
    });
    const { chain, minConfirmations } = this.options;
    if (row.status !== "confirmed")
      return answer(false, "This receipt is not confirmed on chain yet.");
    if (!chain)
      return answer(false, "Verification is not available on this server.");
    try {
      const mined = await chain.getTransaction(row.transactionHash!);
      // The event is found by its own ID and log, not by the transaction:
      // up to ten receipts share one.
      const event = mined
        ? decodeEvents(mined.logs, row.contractAddress!).find(
            (e) => e.id.toLowerCase() === row.id,
          )
        : undefined;
      const holds =
        mined?.success &&
        mined.confirmations >= minConfirmations &&
        event &&
        event.logIndex === row.logIndex &&
        eventMatches(event, row);
      return holds
        ? answer(true, "The chain holds exactly this receipt.")
        : answer(false, "The chain does not show this receipt.");
    } catch {
      return answer(false, "The network could not be reached. Try again.");
    }
  }

  private publishedView(
    tx: TransactionRow,
    head: number | null,
  ): PublishedTransaction {
    return {
      transactionHash: tx.transactionHash,
      transactionUrl: `${EXPLORER}/tx/${tx.transactionHash}`,
      status: tx.status,
      blockNumber: tx.blockNumber,
      confirmations:
        tx.blockNumber !== null && head !== null
          ? head - tx.blockNumber + 1
          : null,
      receiptCount: tx.receiptCount,
      sender: tx.sender,
      submittedAt: tx.submittedAt.toISOString(),
      confirmedAt: tx.confirmedAt?.toISOString() ?? null,
      lastError: tx.lastError,
    };
  }

  /** Everything the administrator's Chain page shows. */
  /** Account 2, as the admin page shows it: live role check, no secrets. */
  private async publisherView(
    contract: string | undefined,
  ): Promise<ChainOverview["publisher"]> {
    const running = this.options.publisher?.status();
    const address = running?.address ?? this.options.publisherAddress;
    if (!address) return null;
    let isSubmitter = running?.isSubmitter ?? null;
    if (contract && this.options.chain)
      isSubmitter = await this.options.chain
        .hasSubmitterRole(contract, address)
        .catch(() => isSubmitter);
    return {
      address,
      enabled: Boolean(running),
      state: running
        ? "running"
        : (this.options.publisherState ?? "switched_off"),
      isSubmitter,
      lastRunAt: running?.lastRunAt ?? null,
      lastPublishedAt: running?.lastPublishedAt ?? null,
      lastError: running?.lastError ?? null,
      inFlight: running?.inFlight ?? null,
    };
  }

  async overview(): Promise<ChainOverview> {
    const { store } = this;
    const contract = await this.options.publishing?.contract();
    const base = {
      chainId: POLYGON_AMOY_CHAIN_ID,
      rpcConfigured: Boolean(this.options.chain),
      confirmationsRequired: this.options.minConfirmations,
      maxPerTransaction: MAX_RECEIPTS_PER_TRANSACTION,
    } as const;
    const publisher = await this.publisherView(contract?.address);
    const expectedAdmin = this.options.adminAddress ?? null;
    const deployment = contract?.deployment;
    const deploymentView = deployment
      ? {
          address: deployment.address,
          addressUrl: `${EXPLORER}/address/${deployment.address}`,
          transactionHash: deployment.transactionHash,
          transactionUrl: `${EXPLORER}/tx/${deployment.transactionHash}`,
          deployer: deployment.deployer,
          blockNumber: deployment.blockNumber,
          deployedAt: deployment.createdAt.toISOString(),
        }
      : null;
    const contractView = {
      contractSource: contract?.source ?? null,
      contractAddress: contract?.address ?? null,
      contractUrl: contract ? `${EXPLORER}/address/${contract.address}` : null,
      deployment: deploymentView,
    };
    if (!store) {
      // Purchases are not recorded, but a registered contract is still shown
      // and its pause state read from the chain.
      const paused =
        contract && this.options.chain
          ? await this.options.chain
              .isPaused(contract.address)
              .catch(() => null)
          : null;
      return {
        ...base,
        publisher,
        expectedAdmin,
        enabled: false,
        ...contractView,
        paused,
        pending: [],
        pendingTotal: 0,
        transactions: [],
        counts: {},
      };
    }
    const pending = await store.listPending(200);
    let head: number | null = null;
    let paused: boolean | null = null;
    if (this.options.chain) {
      head = await this.options.chain.getBlockNumber().catch(() => null);
      if (contract)
        paused = await this.options.chain
          .isPaused(contract.address)
          .catch(() => null);
    }
    const pendingView = (
      row: (typeof pending.rows)[number],
    ): PendingReceipt => ({
      receiptId: row.id,
      kind: row.kind,
      itemId: row.itemId,
      itemName: this.options.nameOf(row.itemId),
      snowflakes: row.snowflakes,
      at: Math.floor(row.occurredAt.getTime() / 1000),
      playerReference: row.playerReference,
      itemReference: row.itemReference,
      parentId: row.parentId,
      schemaVersion: row.schemaVersion,
      createdAt: row.createdAt.toISOString(),
      blocked: row.parentConfirmed
        ? null
        : "Waits for its purchase to be confirmed",
    });
    return {
      ...base,
      publisher,
      expectedAdmin,
      enabled: true,
      ...contractView,
      paused,
      pending: pending.rows.map(pendingView),
      pendingTotal: pending.total,
      transactions: (await store.recentTransactions(30)).map((tx) =>
        this.publishedView(tx, head),
      ),
      counts: await store.counts(),
    };
  }
}
