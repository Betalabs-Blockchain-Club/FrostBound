/**
 * Accepts what an administrator did from MetaMask: a deployed contract or a
 * published transaction. Nothing is believed until the chain, read through the
 * server's own RPC, shows it, and shows it matching the database.
 */
import { keccak256 } from "viem";
import {
  MAX_RECEIPTS_PER_TRANSACTION,
  POLYGON_AMOY_CHAIN_ID,
  isValidEvmAddress,
} from "@frostbound/contracts";
import { RECEIPT_ARTIFACT } from "@frostbound/contracts/receipt-artifact";
import { ApiRouteError } from "../../http/router.js";
import {
  decodeEvents,
  eventMatches,
  type MinedTransaction,
  type ReceiptChain,
} from "./chain.js";
import type { ContractRow, ReceiptStore } from "./store.js";

const HASH = /^0x[0-9a-fA-F]{64}$/;

export interface ResolvedContract {
  address: string;
  source: "environment" | "deployment";
  deployment: ContractRow | undefined;
}

export class ReceiptPublishing {
  constructor(
    private readonly options: {
      store: ReceiptStore;
      chain: ReceiptChain | undefined;
      /** PURCHASE_RECEIPT_CONTRACT_ADDRESS, if one is pinned. */
      pinnedAddress?: string | undefined;
      /** The automated publisher (account 2), if there is one. */
      publisherAddress?: string | undefined;
      /** Account 1, the expected administrator (lower case). */
      adminAddress?: string | undefined;
      minConfirmations: number;
      now?: () => Date;
    },
  ) {}

  private now() {
    return this.options.now?.() ?? new Date();
  }

  /** The address in the environment wins; otherwise the verified deployment. */
  async contract(): Promise<ResolvedContract | null> {
    const deployment = await this.options.store.latestContract();
    const pinned = this.options.pinnedAddress?.trim();
    if (pinned && isValidEvmAddress(pinned))
      return {
        address: pinned.toLowerCase(),
        source: "environment",
        deployment,
      };
    return deployment
      ? { address: deployment.address, source: "deployment", deployment }
      : null;
  }

  private chain(): ReceiptChain {
    if (!this.options.chain)
      throw new ApiRouteError(
        503,
        "CHAIN_NOT_CONFIGURED",
        "No Polygon Amoy RPC is configured on the server",
      );
    return this.options.chain;
  }

  private async mined(hash: string): Promise<MinedTransaction> {
    if (!HASH.test(hash))
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "transactionHash must be a 0x transaction hash",
      );
    const chain = this.chain();
    let mined: MinedTransaction | null;
    try {
      await chain.assertAmoy();
      mined = await chain.getTransaction(hash.toLowerCase());
    } catch {
      throw new ApiRouteError(
        503,
        "CHAIN_UNAVAILABLE",
        "Polygon Amoy could not be reached. Try again.",
      );
    }
    if (!mined)
      throw new ApiRouteError(
        409,
        "TRANSACTION_NOT_MINED",
        "The chain does not show this transaction yet. Wait and try again.",
      );
    if (!mined.success)
      throw new ApiRouteError(
        422,
        "TRANSACTION_FAILED",
        "That transaction was reverted on chain.",
      );
    if (mined.chainId !== null && mined.chainId !== POLYGON_AMOY_CHAIN_ID)
      throw new ApiRouteError(
        422,
        "WRONG_NETWORK",
        "That transaction is not on Polygon Amoy.",
      );
    return mined;
  }

  /** Saves a contract the administrator deployed, once it checks out. */
  async recordDeployment(hash: string): Promise<ContractRow> {
    const mined = await this.mined(hash);
    const address = mined.contractAddress?.toLowerCase();
    if (!address || mined.to !== null)
      throw new ApiRouteError(
        422,
        "NOT_A_DEPLOYMENT",
        "That transaction did not create a contract.",
      );
    if (mined.confirmations < this.options.minConfirmations)
      throw new ApiRouteError(
        409,
        "NOT_CONFIRMED",
        `Wait for ${this.options.minConfirmations} confirmations (${mined.confirmations} so far).`,
      );
    const chain = this.chain();
    const code = await chain.getCode(address);
    if (
      !code ||
      keccak256(code as `0x${string}`) !== RECEIPT_ARTIFACT.runtimeCodeHash
    )
      throw new ApiRouteError(
        422,
        "WRONG_CONTRACT",
        "The code at that address is not FrostBoundPurchaseReceipt.",
      );
    // Both accounts are pinned in the configuration. Nothing is guessed from
    // whoever happened to deploy.
    const { adminAddress, publisherAddress } = this.options;
    if (!adminAddress || !publisherAddress || adminAddress === publisherAddress)
      throw new ApiRouteError(
        409,
        "DEPLOYMENT_NOT_CONFIGURED",
        "RECEIPT_ADMIN_ADDRESS and RECEIPT_PUBLISHER_ADDRESS must be set, and different, to record a deployment.",
      );
    if (mined.from.toLowerCase() !== adminAddress)
      throw new ApiRouteError(
        422,
        "WRONG_ADMIN",
        "The contract was not deployed by the expected administrator account.",
      );
    const [
      adminIsAdmin,
      adminIsSubmitter,
      adminIsPauser,
      pubIsSubmitter,
      pubIsAdmin,
      pubIsPauser,
    ] = await Promise.all([
      chain.hasAdminRole(address, adminAddress),
      chain.hasSubmitterRole(address, adminAddress),
      chain.hasPauserRole(address, adminAddress),
      chain.hasSubmitterRole(address, publisherAddress),
      chain.hasAdminRole(address, publisherAddress),
      chain.hasPauserRole(address, publisherAddress),
    ]);
    // Account 1 administers and may pause; account 2 only publishes.
    if (!adminIsAdmin || !adminIsPauser || adminIsSubmitter)
      throw new ApiRouteError(
        422,
        "ROLES_NOT_ASSIGNED",
        "The administrator account must hold the admin and pauser roles, and not the submitter role.",
      );
    if (!pubIsSubmitter || pubIsAdmin || pubIsPauser)
      throw new ApiRouteError(
        422,
        "ROLES_NOT_ASSIGNED",
        "The publisher account must hold the submitter role and nothing else.",
      );
    await this.options.store.saveContract({
      address,
      transactionHash: hash.toLowerCase(),
      deployer: mined.from.toLowerCase(),
      blockNumber: mined.blockNumber,
      runtimeCodeHash: RECEIPT_ARTIFACT.runtimeCodeHash,
    });
    return (await this.options.store.latestContract())!;
  }

  /**
   * Attaches a published transaction to its receipts after checking the chain
   * and the database agree on every one of them.
   */
  async submitTransaction(hash: string): Promise<{ receiptCount: number }> {
    const contract = await this.contract();
    if (!contract)
      throw new ApiRouteError(
        409,
        "NO_CONTRACT",
        "No receipt contract is configured or deployed yet.",
      );
    const mined = await this.mined(hash);
    if (mined.to?.toLowerCase() !== contract.address)
      throw new ApiRouteError(
        422,
        "WRONG_CONTRACT",
        "That transaction was not sent to the receipt contract.",
      );
    const events = decodeEvents(mined.logs, contract.address);
    if (!events.length || events.length > MAX_RECEIPTS_PER_TRANSACTION)
      throw new ApiRouteError(
        422,
        "NO_RECEIPTS",
        "That transaction recorded no receipts, or too many.",
      );
    let allowed: boolean;
    try {
      allowed = await this.chain().hasSubmitterRole(
        contract.address,
        mined.from,
      );
    } catch {
      throw new ApiRouteError(
        503,
        "CHAIN_UNAVAILABLE",
        "Polygon Amoy could not be reached. Try again.",
      );
    }
    if (!allowed)
      throw new ApiRouteError(
        422,
        "NOT_A_SUBMITTER",
        "The sender is not allowed to publish receipts.",
      );

    const store = this.options.store;
    const rows = await store.getMany(events.map((event) => event.id));
    const byId = new Map(rows.map((row) => [row.id, row]));
    for (const event of events) {
      const row = byId.get(event.id.toLowerCase());
      if (!row)
        throw new ApiRouteError(
          422,
          "UNKNOWN_RECEIPT",
          "The transaction holds a receipt this server never made.",
        );
      if (!eventMatches(event, row))
        throw new ApiRouteError(
          422,
          "RECEIPT_MISMATCH",
          "A recorded event differs from what the database holds.",
        );
      if (row.status !== "queued" && row.transactionHash !== hash.toLowerCase())
        throw new ApiRouteError(
          409,
          "ALREADY_PUBLISHED",
          "A receipt in that transaction was already published.",
        );
      if (row.kind === "refund") {
        const parent = row.parentId
          ? (byId.get(row.parentId) ?? (await store.get(row.parentId)))
          : undefined;
        if (!parent || parent.status !== "confirmed")
          throw new ApiRouteError(
            409,
            "PURCHASE_NOT_CONFIRMED",
            "A refund waits for its purchase to be confirmed.",
          );
      }
    }
    const result = await store.publish({
      transactionHash: hash.toLowerCase(),
      contractAddress: contract.address,
      sender: mined.from.toLowerCase(),
      events: events.map((event) => ({
        id: event.id.toLowerCase(),
        logIndex: event.logIndex,
      })),
      status:
        mined.confirmations >= this.options.minConfirmations
          ? "confirmed"
          : "confirming",
      blockNumber: mined.blockNumber,
      blockHash: mined.blockHash,
      gasUsed: mined.gasUsed,
      effectiveGasPrice: mined.effectiveGasPrice,
      now: this.now(),
    });
    if (result === "already-published")
      throw new ApiRouteError(
        409,
        "ALREADY_PUBLISHED",
        "A receipt in that transaction was already published.",
      );
    return { receiptCount: events.length };
  }
}
