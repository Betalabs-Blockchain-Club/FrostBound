import { POLYGON_AMOY_CHAIN_ID } from "@frostbound/contracts";

export interface BroadcastTransferRequest {
  to: `0x${string}`;
  valueWei: string;
  nonce: number;
  chainId: typeof POLYGON_AMOY_CHAIN_ID;
}

export interface BroadcastTransferResult {
  transactionHash: `0x${string}`;
}

export interface TransferReceiptObservation {
  status: "pending" | "confirmed" | "reverted";
  blockNumber?: number;
  gasUsed?: string;
  effectiveGasPriceWei?: string;
}

/**
 * Protected event-wallet signer boundary. Implementations read signer keys
 * exclusively from a server-side secret manager (`EVENT_WALLET_SIGNER_SECRET_REF`)
 * and never expose secret material to API responses or frontend bundles.
 */
export interface ProtectedSignerAdapter {
  getEventWalletAddress(): string;
  getNextChainNonce(): Promise<number>;
  signAndBroadcastTransfer(
    request: BroadcastTransferRequest,
  ): Promise<BroadcastTransferResult>;
  getTransactionReceipt(
    transactionHash: string,
  ): Promise<TransferReceiptObservation>;
  findTransactionByNonce(nonce: number): Promise<string | null>;
}

/** Deterministic in-memory mock signer for unit & crash-recovery testing. */
export class MockProtectedSigner implements ProtectedSignerAdapter {
  private chainNonce = 0;
  private txCounter = 0;
  readonly broadcasted: Array<BroadcastTransferRequest & { hash: string }> = [];
  readonly receipts = new Map<string, TransferReceiptObservation>();
  failNextBroadcastWithAmbiguousTimeout = false;
  broadcastOnTimeoutAnyway = false;

  constructor(
    private readonly address: string = "0x9999999999999999999999999999999999999999",
  ) {}

  getEventWalletAddress(): string {
    return this.address;
  }

  async getNextChainNonce(): Promise<number> {
    return this.chainNonce;
  }

  async signAndBroadcastTransfer(
    request: BroadcastTransferRequest,
  ): Promise<BroadcastTransferResult> {
    this.txCounter += 1;
    const hash =
      `0x${this.txCounter.toString(16).padStart(64, "0")}` as `0x${string}`;

    if (this.failNextBroadcastWithAmbiguousTimeout) {
      this.failNextBroadcastWithAmbiguousTimeout = false;
      if (this.broadcastOnTimeoutAnyway) {
        this.chainNonce = Math.max(this.chainNonce, request.nonce + 1);
        this.broadcasted.push({ ...request, hash });
        this.receipts.set(hash, {
          status: "confirmed",
          blockNumber: 12000 + this.txCounter,
          gasUsed: "21000",
          effectiveGasPriceWei: "30000000000",
        });
      }
      throw new Error("RPC timeout waiting for broadcast acknowledgement");
    }

    this.chainNonce = Math.max(this.chainNonce, request.nonce + 1);
    this.broadcasted.push({ ...request, hash });
    this.receipts.set(hash, {
      status: "confirmed",
      blockNumber: 12000 + this.txCounter,
      gasUsed: "21000",
      effectiveGasPriceWei: "30000000000",
    });
    return { transactionHash: hash };
  }

  async getTransactionReceipt(
    transactionHash: string,
  ): Promise<TransferReceiptObservation> {
    return (
      this.receipts.get(transactionHash) ?? {
        status: "pending",
      }
    );
  }

  async findTransactionByNonce(nonce: number): Promise<string | null> {
    return this.broadcasted.find((tx) => tx.nonce === nonce)?.hash ?? null;
  }
}
