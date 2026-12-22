import {
  isValidEvmAddress,
  POLYGON_AMOY_CHAIN_ID,
} from "@frostbound/contracts";
import { createPublicClient, getAddress, http } from "viem";
import { polygonAmoy } from "viem/chains";
import { PAYMENT_ROUTER_ABI } from "./abi.js";

export interface PaymentRouterReader {
  getChainId(): Promise<number>;
  getBytecode(address: `0x${string}`): Promise<`0x${string}` | undefined>;
  readTreasuryRecipient(address: `0x${string}`): Promise<string>;
}

export interface RouterVerificationResult {
  chainId: typeof POLYGON_AMOY_CHAIN_ID;
  routerAddress: `0x${string}`;
  treasuryRecipient: `0x${string}`;
}

export class ViemPaymentRouterReader implements PaymentRouterReader {
  private readonly client;

  constructor(rpcUrl: string, timeoutMs = 8_000) {
    this.client = createPublicClient({
      chain: polygonAmoy,
      transport: http(rpcUrl, { timeout: timeoutMs, retryCount: 1 }),
    });
  }

  getChainId(): Promise<number> {
    return this.client.getChainId();
  }

  getBytecode(address: `0x${string}`): Promise<`0x${string}` | undefined> {
    return this.client.getBytecode({ address });
  }

  async readTreasuryRecipient(address: `0x${string}`): Promise<string> {
    return this.client.readContract({
      address,
      abi: PAYMENT_ROUTER_ABI,
      functionName: "treasuryRecipient",
    });
  }
}

/**
 * Verifies that the deployed `FrostBoundPaymentRouter` on Polygon Amoy (80002)
 * exists on-chain and forwards strictly to the organizer-approved event wallet.
 */
export async function verifyPaymentRouterDeployment(
  reader: PaymentRouterReader,
  routerAddress: string,
  expectedTreasuryAddress: string,
): Promise<RouterVerificationResult> {
  if (!isValidEvmAddress(routerAddress)) {
    throw new Error("Invalid FROSTBOUND_PAYMENT_ROUTER_ADDRESS");
  }
  if (!isValidEvmAddress(expectedTreasuryAddress)) {
    throw new Error("Invalid expected EVENT_WALLET_ADDRESS");
  }

  const normalizedRouter = getAddress(routerAddress);
  const normalizedExpectedTreasury = getAddress(expectedTreasuryAddress);

  const chainId = await reader.getChainId();
  if (chainId !== POLYGON_AMOY_CHAIN_ID) {
    throw new Error(
      `Payment router RPC returned chainId ${chainId}; expected Polygon Amoy (${POLYGON_AMOY_CHAIN_ID})`,
    );
  }

  const bytecode = await reader.getBytecode(normalizedRouter);
  if (!bytecode || bytecode === "0x") {
    throw new Error(
      `No contract bytecode found at payment router address ${normalizedRouter} on Polygon Amoy`,
    );
  }

  const actualTreasury = await reader.readTreasuryRecipient(normalizedRouter);
  if (!isValidEvmAddress(actualTreasury)) {
    throw new Error(
      `Payment router returned invalid treasuryRecipient: ${actualTreasury}`,
    );
  }

  const normalizedActualTreasury = getAddress(actualTreasury);
  if (normalizedActualTreasury !== normalizedExpectedTreasury) {
    throw new Error(
      `Payment router treasuryRecipient (${normalizedActualTreasury}) does not match approved EVENT_WALLET_ADDRESS (${normalizedExpectedTreasury})`,
    );
  }

  return {
    chainId: POLYGON_AMOY_CHAIN_ID,
    routerAddress: normalizedRouter,
    treasuryRecipient: normalizedActualTreasury,
  };
}
