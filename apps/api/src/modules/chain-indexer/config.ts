import { POLYGON_AMOY_CHAIN_ID_NUM } from "@frostbound/contracts";
import { resolveSecretRef } from "../../config/secretRef.js";
import {
  FailoverAmoyRpcClient,
  ViemAmoyRpcClient,
  type AmoyRpcClient,
} from "./rpc.js";
import { ChainIndexerService, type TransactionAssociator } from "./service.js";
import {
  InMemoryIndexerStore,
  JsonFileIndexerStore,
  type DurableIndexerStore,
} from "./store.js";

function parsePositiveInt(
  raw: string | undefined,
  fallback: number,
  name: string,
): number {
  const trimmed = raw?.trim();
  if (!trimmed) return fallback;
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return parsed;
}

function parseOptionalPositiveInt(
  raw: string | undefined,
  name: string,
): number | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return parsed;
}

export interface LoadedChainIndexer {
  indexer: ChainIndexerService;
  pollIntervalMs: number;
}

/**
 * Builds the production Polygon Amoy ChainIndexerService from environment variables.
 * Returns `null` when `CHAIN_INDEXER_ENABLED` is not `"true"`.
 * Fails closed if enabled with a wrong chain ID or missing primary RPC reference.
 */
export function loadChainIndexerFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  associator?: TransactionAssociator,
  clientFactory: (url: string) => AmoyRpcClient = (url) =>
    new ViemAmoyRpcClient(url),
): LoadedChainIndexer | null {
  if (env.CHAIN_INDEXER_ENABLED?.trim().toLowerCase() !== "true") {
    return null;
  }

  const configuredChainId = env.POLYGON_AMOY_CHAIN_ID?.trim() || "80002";
  if (Number(configuredChainId) !== POLYGON_AMOY_CHAIN_ID_NUM) {
    throw new Error(
      `Unsupported POLYGON_AMOY_CHAIN_ID (${configuredChainId}); only ${POLYGON_AMOY_CHAIN_ID_NUM} is allowed`,
    );
  }

  const primaryUrl = resolveSecretRef(env.POLYGON_AMOY_RPC_PRIMARY_SECRET_REF, {
    allowUrl: true,
    env,
    label: "POLYGON_AMOY_RPC_PRIMARY_SECRET_REF",
  });
  const fallbackRef = env.POLYGON_AMOY_RPC_FALLBACK_SECRET_REF?.trim();
  const fallbackClient = fallbackRef
    ? clientFactory(
        resolveSecretRef(fallbackRef, {
          allowUrl: true,
          env,
          label: "POLYGON_AMOY_RPC_FALLBACK_SECRET_REF",
        }),
      )
    : undefined;

  const rpc = new FailoverAmoyRpcClient(
    clientFactory(primaryUrl),
    fallbackClient,
  );

  const statePath = env.CHAIN_INDEXER_STATE_PATH?.trim();
  const store: DurableIndexerStore = statePath
    ? new JsonFileIndexerStore(statePath)
    : new InMemoryIndexerStore();

  const startBlock = parseOptionalPositiveInt(
    env.CHAIN_INDEXER_START_BLOCK,
    "CHAIN_INDEXER_START_BLOCK",
  );
  const minConfirmations = parsePositiveInt(
    env.CHAIN_INDEXER_MIN_CONFIRMATIONS,
    2,
    "CHAIN_INDEXER_MIN_CONFIRMATIONS",
  );
  const reorgLookbackBlocks = parsePositiveInt(
    env.CHAIN_INDEXER_REORG_LOOKBACK_BLOCKS,
    12,
    "CHAIN_INDEXER_REORG_LOOKBACK_BLOCKS",
  );
  const pollIntervalMs = parsePositiveInt(
    env.CHAIN_INDEXER_POLL_INTERVAL_MS,
    15_000,
    "CHAIN_INDEXER_POLL_INTERVAL_MS",
  );

  const indexer = new ChainIndexerService(
    rpc,
    store,
    {
      enabled: true,
      eventWalletAddress: env.EVENT_WALLET_ADDRESS?.trim(),
      paymentRouterAddress: env.FROSTBOUND_PAYMENT_ROUTER_ADDRESS?.trim(),
      startBlock,
      minConfirmations,
      reorgLookbackBlocks,
    },
    associator,
  );

  return { indexer, pollIntervalMs };
}
