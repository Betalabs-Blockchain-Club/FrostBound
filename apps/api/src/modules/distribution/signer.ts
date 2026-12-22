import {
  isValidEvmAddress,
  isValidWei,
  POLYGON_AMOY_CHAIN_ID,
  PROPOSED_STARTER_ALLOCATION_WEI,
  validateAllocationConfig,
  type AllocationPolicyConfig,
} from "@frostbound/contracts";
import { createPublicClient, createWalletClient, getAddress, http } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { polygonAmoy } from "viem/chains";
import { resolveSecretRef } from "../../config/secretRef.js";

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

export interface ViemAmoySignerConfig {
  rpcUrl: string;
  privateKeyHex: `0x${string}`;
  expectedEventWalletAddress: string;
  /** Refuse to sign above this max fee per gas (default: 150 gwei). */
  maxFeePerGasWei?: bigint | undefined;
  /** Minimum POL reserve (in wei) left in the event wallet after each transfer. */
  minGasReserveWei?: bigint | undefined;
  /** Gas limit for a plain native POL transfer (default: 21000). */
  gasLimit?: bigint | undefined;
  /** Maximum recent blocks to scan when reconciling an unknown broadcast by nonce. */
  nonceScanBlocks?: number | undefined;
}

const DEFAULT_MAX_FEE_PER_GAS_WEI = 150_000_000_000n; // 150 gwei
const DEFAULT_NATIVE_GAS_LIMIT = 21_000n;

function normalizePrivateKeyHex(raw: string): `0x${string}` {
  const trimmed = raw.trim();
  const normalized = trimmed.startsWith("0x") ? trimmed : `0x${trimmed}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(normalized)) {
    throw new Error(
      "Signer secret referenced by EVENT_WALLET_SIGNER_SECRET_REF is not a valid 32-byte hex key",
    );
  }
  return normalized as `0x${string}`;
}

/**
 * Production Polygon Amoy (80002) signer adapter with fail-closed custody,
 * chain ID, fee-ceiling, and gas-reserve guards.
 */
export class ViemAmoyProtectedSigner implements ProtectedSignerAdapter {
  private readonly account: PrivateKeyAccount;
  private readonly publicClient;
  private readonly walletClient;
  private readonly maxFeePerGasWei: bigint;
  private readonly minGasReserveWei: bigint;
  private readonly gasLimit: bigint;
  private readonly nonceScanBlocks: number;

  constructor(config: ViemAmoySignerConfig) {
    if (!isValidEvmAddress(config.expectedEventWalletAddress)) {
      throw new Error("Invalid EVENT_WALLET_ADDRESS for signer verification");
    }
    this.account = privateKeyToAccount(
      normalizePrivateKeyHex(config.privateKeyHex),
    );
    const expected = getAddress(config.expectedEventWalletAddress);
    if (this.account.address !== expected) {
      throw new Error(
        `Signer address (${this.account.address}) does not match approved EVENT_WALLET_ADDRESS (${expected})`,
      );
    }

    this.maxFeePerGasWei =
      config.maxFeePerGasWei ?? DEFAULT_MAX_FEE_PER_GAS_WEI;
    this.minGasReserveWei = config.minGasReserveWei ?? 0n;
    this.gasLimit = config.gasLimit ?? DEFAULT_NATIVE_GAS_LIMIT;
    this.nonceScanBlocks = config.nonceScanBlocks ?? 250;

    const transport = http(config.rpcUrl, { timeout: 10_000, retryCount: 1 });
    this.publicClient = createPublicClient({ chain: polygonAmoy, transport });
    this.walletClient = createWalletClient({
      account: this.account,
      chain: polygonAmoy,
      transport,
    });
  }

  getEventWalletAddress(): string {
    return this.account.address;
  }

  async verifyChainId(): Promise<void> {
    const chainId = await this.publicClient.getChainId();
    if (chainId !== POLYGON_AMOY_CHAIN_ID) {
      throw new Error(
        `Distribution RPC returned chainId ${chainId}; expected Polygon Amoy (${POLYGON_AMOY_CHAIN_ID})`,
      );
    }
  }

  async getNextChainNonce(): Promise<number> {
    await this.verifyChainId();
    return this.publicClient.getTransactionCount({
      address: this.account.address,
      blockTag: "pending",
    });
  }

  async signAndBroadcastTransfer(
    request: BroadcastTransferRequest,
  ): Promise<BroadcastTransferResult> {
    if (request.chainId !== POLYGON_AMOY_CHAIN_ID) {
      throw new Error(
        `Refusing transfer on chainId ${request.chainId}; only Polygon Amoy (${POLYGON_AMOY_CHAIN_ID}) is allowed`,
      );
    }
    await this.verifyChainId();

    const fees = await this.publicClient.estimateFeesPerGas();
    const maxFeePerGas =
      fees.maxFeePerGas ?? fees.gasPrice ?? this.maxFeePerGasWei;
    if (maxFeePerGas > this.maxFeePerGasWei) {
      throw new Error(
        `Current fee (${maxFeePerGas.toString()} wei) exceeds configured maxFeePerGas ceiling (${this.maxFeePerGasWei.toString()} wei)`,
      );
    }

    const valueWei = BigInt(request.valueWei);
    const maxGasCostWei = this.gasLimit * maxFeePerGas;
    const balanceWei = await this.publicClient.getBalance({
      address: this.account.address,
    });
    const requiredWei = valueWei + maxGasCostWei + this.minGasReserveWei;
    if (balanceWei < requiredWei) {
      throw new Error(
        "Event wallet balance is below transfer value + gas ceiling + required gas reserve",
      );
    }

    const transactionHash = await this.walletClient.sendTransaction({
      account: this.account,
      chain: polygonAmoy,
      to: request.to,
      value: valueWei,
      nonce: request.nonce,
      gas: this.gasLimit,
      maxFeePerGas,
      ...(fees.maxPriorityFeePerGas !== undefined
        ? { maxPriorityFeePerGas: fees.maxPriorityFeePerGas }
        : {}),
    });

    return { transactionHash };
  }

  async getTransactionReceipt(
    transactionHash: string,
  ): Promise<TransferReceiptObservation> {
    try {
      const receipt = await this.publicClient.getTransactionReceipt({
        hash: transactionHash as `0x${string}`,
      });
      return {
        status: receipt.status === "success" ? "confirmed" : "reverted",
        blockNumber: Number(receipt.blockNumber),
        gasUsed: receipt.gasUsed.toString(),
        effectiveGasPriceWei: receipt.effectiveGasPrice.toString(),
      };
    } catch {
      return { status: "pending" };
    }
  }

  async findTransactionByNonce(nonce: number): Promise<string | null> {
    const latest = await this.publicClient.getBlockNumber();
    const minBlock =
      latest > BigInt(this.nonceScanBlocks)
        ? latest - BigInt(this.nonceScanBlocks)
        : 0n;
    const senderLower = this.account.address.toLowerCase();

    for (let blockNum = latest; blockNum >= minBlock; blockNum -= 1n) {
      const block = await this.publicClient.getBlock({
        blockNumber: blockNum,
        includeTransactions: true,
      });
      const match = block.transactions.find(
        (tx) => tx.from.toLowerCase() === senderLower && tx.nonce === nonce,
      );
      if (match) {
        return match.hash;
      }
      if (blockNum === 0n) break;
    }
    return null;
  }
}

export interface LoadedDistributionConfig {
  signer: ProtectedSignerAdapter;
  policy: AllocationPolicyConfig;
  statePath?: string | undefined;
}

/**
 * Loads the production POL distribution configuration from env.
 * Returns `null` when `DISTRIBUTION_WORKER_ENABLED` is not `"true"`.
 * Fails closed unless organizer approval, caps, wallet address, RPC ref, and
 * signer secret ref (`env:` or `file:` only) are all explicitly configured.
 */
export function loadDistributionConfigFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): LoadedDistributionConfig | null {
  if (env.DISTRIBUTION_WORKER_ENABLED?.trim().toLowerCase() !== "true") {
    return null;
  }

  const organizerApproved =
    env.DISTRIBUTION_ORGANIZER_APPROVED?.trim().toLowerCase() === "true";
  if (!organizerApproved) {
    throw new Error(
      "DISTRIBUTION_WORKER_ENABLED=true requires DISTRIBUTION_ORGANIZER_APPROVED=true",
    );
  }

  const configuredChainId = env.POLYGON_AMOY_CHAIN_ID?.trim() || "80002";
  if (Number(configuredChainId) !== POLYGON_AMOY_CHAIN_ID) {
    throw new Error(
      `Unsupported POLYGON_AMOY_CHAIN_ID (${configuredChainId}); only ${POLYGON_AMOY_CHAIN_ID} is allowed`,
    );
  }

  const eventWalletAddress = env.EVENT_WALLET_ADDRESS?.trim() ?? "";
  if (!isValidEvmAddress(eventWalletAddress)) {
    throw new Error(
      "Valid EVENT_WALLET_ADDRESS is required when distribution worker is enabled",
    );
  }

  const participantCapRaw = env.DISTRIBUTION_PARTICIPANT_CAP?.trim() ?? "";
  const participantCap = Number(participantCapRaw);
  if (!Number.isInteger(participantCap) || participantCap <= 0) {
    throw new Error(
      "DISTRIBUTION_PARTICIPANT_CAP must be a positive integer when distribution worker is enabled",
    );
  }

  const allocationWei =
    env.STARTER_ALLOCATION_WEI?.trim() || PROPOSED_STARTER_ALLOCATION_WEI;
  const globalAllocationCapWei = env.DISTRIBUTION_GLOBAL_CAP_WEI?.trim() ?? "";
  if (!isValidWei(allocationWei) || !isValidWei(globalAllocationCapWei)) {
    throw new Error(
      "STARTER_ALLOCATION_WEI and DISTRIBUTION_GLOBAL_CAP_WEI must be valid integer wei values",
    );
  }

  const minGasReserveWeiRaw =
    env.DISTRIBUTION_MIN_GAS_RESERVE_WEI?.trim() || "0";
  const maxFeePerGasWeiRaw =
    env.DISTRIBUTION_MAX_FEE_PER_GAS_WEI?.trim() ||
    DEFAULT_MAX_FEE_PER_GAS_WEI.toString();
  if (!isValidWei(minGasReserveWeiRaw) || !isValidWei(maxFeePerGasWeiRaw)) {
    throw new Error(
      "DISTRIBUTION_MIN_GAS_RESERVE_WEI and DISTRIBUTION_MAX_FEE_PER_GAS_WEI must be valid integer wei values",
    );
  }

  const policy: AllocationPolicyConfig = {
    workerEnabled: true,
    organizerApproved: true,
    paused: false,
    allocationWei,
    participantCap,
    globalAllocationCapWei,
    eventWalletAddress: getAddress(eventWalletAddress),
    chainId: POLYGON_AMOY_CHAIN_ID,
    note: "Organizer-approved POL distribution configuration loaded from environment.",
  };

  const validation = validateAllocationConfig(policy);
  if (!validation.valid) {
    throw new Error(
      `Invalid distribution policy: ${validation.errors.join("; ")}`,
    );
  }

  const rpcUrl = resolveSecretRef(env.POLYGON_AMOY_RPC_PRIMARY_SECRET_REF, {
    allowUrl: true,
    env,
    label: "POLYGON_AMOY_RPC_PRIMARY_SECRET_REF",
  });
  const privateKeyHex = normalizePrivateKeyHex(
    resolveSecretRef(env.EVENT_WALLET_SIGNER_SECRET_REF, {
      allowUrl: false,
      env,
      label: "EVENT_WALLET_SIGNER_SECRET_REF",
    }),
  );

  const signer = new ViemAmoyProtectedSigner({
    rpcUrl,
    privateKeyHex,
    expectedEventWalletAddress: policy.eventWalletAddress,
    minGasReserveWei: BigInt(minGasReserveWeiRaw),
    maxFeePerGasWei: BigInt(maxFeePerGasWeiRaw),
  });

  return {
    signer,
    policy,
    statePath: env.DISTRIBUTION_STATE_PATH?.trim() || undefined,
  };
}
