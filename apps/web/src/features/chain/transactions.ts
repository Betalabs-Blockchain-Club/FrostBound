/**
 * What the Chain page can ask MetaMask to sign: one deployment of the receipt
 * contract, and calls to its record functions. Every one is estimated first and
 * shown to the administrator; nothing is sent until they confirm in MetaMask.
 */
import {
  createPublicClient,
  createWalletClient,
  custom,
  concatHex,
  encodeAbiParameters,
  keccak256,
  type Hex,
  type PublicClient,
} from "viem";
import { polygonAmoy } from "viem/chains";
import {
  publishCall,
  RECEIPT_ABI,
  type PendingReceipt,
} from "@frostbound/contracts";
import type { Eip1193Provider } from "./wallet.js";

/** A day's wait before the admin role can be handed to another wallet. */
export const ADMIN_DELAY_SECONDS = 86_400;

export interface GasQuote {
  /** What the node says the call needs. */
  gas: bigint;
  /** What is offered to MetaMask: the estimate plus a fifth. */
  gasLimit: bigint;
  maxFeePerGas: bigint;
  /** The most the transaction can cost at that fee. */
  maxCostWei: bigint;
}

export function clientsFor(provider: Eip1193Provider, account: string) {
  const transport = custom(provider);
  return {
    publicClient: createPublicClient({
      chain: polygonAmoy,
      transport,
    }) as PublicClient,
    walletClient: createWalletClient({
      account: account as Hex,
      chain: polygonAmoy,
      transport,
    }),
  };
}

async function quote(
  publicClient: PublicClient,
  call: { account: Hex; to?: Hex; data: Hex },
): Promise<GasQuote> {
  const gas = await publicClient.estimateGas(call);
  const fees = await publicClient.estimateFeesPerGas();
  const gasLimit = (gas * 12n) / 10n;
  return {
    gas,
    gasLimit,
    maxFeePerGas: fees.maxFeePerGas,
    maxCostWei: gasLimit * fees.maxFeePerGas,
  };
}

export async function loadArtifact() {
  return (await import("@frostbound/contracts/receipt-artifact"))
    .RECEIPT_ARTIFACT;
}

export interface DeploymentReview {
  contractName: string;
  chainId: number;
  wallet: string;
  constructorArguments: {
    admin: string;
    submitter: string;
    adminDelaySeconds: number;
  };
  bytecodeHash: string;
  compiler: string;
  data: Hex;
  quote: GasQuote;
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/**
 * Why a deployment must not go ahead, or null if it may. Both accounts are
 * pinned by the server's configuration; nothing is guessed from the wallet.
 */
export function deploymentBlocker(
  connected: string | null | undefined,
  expectedAdmin: string | null | undefined,
  publisher: string | null | undefined,
): string | null {
  if (!expectedAdmin || !ADDRESS.test(expectedAdmin))
    return "The server has no valid RECEIPT_ADMIN_ADDRESS, so it does not know which wallet may deploy.";
  if (!publisher || !ADDRESS.test(publisher))
    return "The server has no valid RECEIPT_PUBLISHER_ADDRESS, so it does not know who will publish receipts.";
  if (publisher.toLowerCase() === expectedAdmin.toLowerCase())
    return "The administrator and the publisher must be different accounts.";
  if (!connected) return "Connect MetaMask first.";
  if (connected.toLowerCase() !== expectedAdmin.toLowerCase())
    return `MetaMask is connected to ${connected}, but only the administrator ${expectedAdmin} may deploy. Switch account in MetaMask.`;
  return null;
}

/** Everything to show before the administrator is asked to sign a deployment. */
export async function reviewDeployment(
  provider: Eip1193Provider,
  account: string,
  /** The accounts the server is configured with: the wallet must be the admin. */
  pinned: {
    admin: string | null | undefined;
    publisher: string | null | undefined;
  },
): Promise<DeploymentReview> {
  const blocked = deploymentBlocker(account, pinned.admin, pinned.publisher);
  if (blocked) throw new Error(blocked);
  const admin = account;
  const submitter = pinned.publisher as string;
  const artifact = await loadArtifact();
  const { publicClient } = clientsFor(provider, account);
  const data = concatHex([
    artifact.bytecode as Hex,
    encodeAbiParameters(
      [{ type: "address" }, { type: "address" }, { type: "uint48" }],
      [admin as Hex, submitter as Hex, ADMIN_DELAY_SECONDS],
    ),
  ]);
  return {
    contractName: artifact.contractName,
    chainId: polygonAmoy.id,
    wallet: account,
    constructorArguments: {
      admin,
      submitter,
      adminDelaySeconds: ADMIN_DELAY_SECONDS,
    },
    bytecodeHash: keccak256(artifact.bytecode as Hex),
    compiler: artifact.compiler,
    data,
    quote: await quote(publicClient, { account: account as Hex, data }),
  };
}

/** Opens MetaMask's confirmation for the reviewed deployment. */
export async function sendDeployment(
  provider: Eip1193Provider,
  review: DeploymentReview,
): Promise<Hex> {
  // MetaMask may have switched account since the review: check again.
  const accounts = (await provider.request({
    method: "eth_accounts",
  })) as string[];
  if (
    review.constructorArguments.admin.toLowerCase() !==
      review.wallet.toLowerCase() ||
    accounts[0]?.toLowerCase() !== review.wallet.toLowerCase()
  )
    throw new Error(
      "MetaMask is no longer on the administrator account. Switch back and review again.",
    );
  const { walletClient } = clientsFor(provider, review.wallet);
  return walletClient.sendTransaction({
    account: review.wallet as Hex,
    chain: polygonAmoy,
    data: review.data,
    gas: review.quote.gasLimit,
  });
}

export interface BatchReview {
  receipts: PendingReceipt[];
  contract: string;
  wallet: string;
  functionName: "recordPurchases" | "recordRefund";
  data: Hex;
  quote: GasQuote;
  snowflakes: number;
}

/**
 * The call for these receipts, estimated by the node. If the contract would
 * refuse it (a repeated ID, a pause, a wallet without the role) the estimate
 * fails and nothing is offered to MetaMask.
 */
export async function reviewBatch(
  provider: Eip1193Provider,
  account: string,
  contract: string,
  receipts: PendingReceipt[],
): Promise<BatchReview> {
  const call = publishCall(receipts);
  const { publicClient } = clientsFor(provider, account);
  return {
    receipts,
    contract,
    wallet: account,
    functionName: call.functionName,
    data: call.data,
    quote: await quote(publicClient, {
      account: account as Hex,
      to: contract as Hex,
      data: call.data,
    }),
    snowflakes: receipts.reduce((sum, r) => sum + r.snowflakes, 0),
  };
}

export async function sendBatch(
  provider: Eip1193Provider,
  review: BatchReview,
): Promise<Hex> {
  const { walletClient } = clientsFor(provider, review.wallet);
  return walletClient.sendTransaction({
    account: review.wallet as Hex,
    chain: polygonAmoy,
    to: review.contract as Hex,
    data: review.data,
    gas: review.quote.gasLimit,
  });
}

/** Whether `account` may publish receipts to `contract`. */
export async function canPublish(
  provider: Eip1193Provider,
  account: string,
  contract: string,
): Promise<boolean> {
  const { publicClient } = clientsFor(provider, account);
  const role = await publicClient.readContract({
    address: contract as Hex,
    abi: RECEIPT_ABI,
    functionName: "SUBMITTER_ROLE",
  });
  return publicClient.readContract({
    address: contract as Hex,
    abi: RECEIPT_ABI,
    functionName: "hasRole",
    args: [role, account as Hex],
  });
}

export type Mined =
  | { state: "pending"; confirmations: 0 }
  | { state: "reverted"; confirmations: number }
  | { state: "mined"; confirmations: number; blockNumber: bigint };

/** One look at a transaction: not mined yet, reverted, or mined and deep. */
export async function inspect(
  publicClient: PublicClient,
  hash: Hex,
): Promise<Mined> {
  const receipt = await publicClient
    .getTransactionReceipt({ hash })
    .catch(() => null);
  if (!receipt) return { state: "pending", confirmations: 0 };
  const head = await publicClient.getBlockNumber({ cacheTime: 0 });
  const confirmations = Number(head - receipt.blockNumber) + 1;
  return receipt.status === "success"
    ? { state: "mined", confirmations, blockNumber: receipt.blockNumber }
    : { state: "reverted", confirmations };
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Waits until `hash` has `required` confirmations, reporting progress. */
export async function waitForConfirmations(
  publicClient: PublicClient,
  hash: Hex,
  required: number,
  onProgress: (seen: Mined) => void,
  options: { intervalMs?: number; signal?: AbortSignal } = {},
): Promise<Mined> {
  for (;;) {
    if (options.signal?.aborted) throw new Error("Stopped waiting.");
    const seen = await inspect(publicClient, hash).catch(
      () => ({ state: "pending", confirmations: 0 }) as Mined,
    );
    onProgress(seen);
    if (seen.state === "reverted") return seen;
    if (seen.state === "mined" && seen.confirmations >= required) return seen;
    await sleep(options.intervalMs ?? 2_000);
  }
}
