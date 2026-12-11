import type { ISODateTime, WalletStatus } from "./index.js";

export const POLYGON_AMOY_CHAIN_ID = 80002 as const;
export const POLYGON_AMOY_EXPLORER_BASE_URL =
  "https://amoy.polygonscan.com" as const;

export interface WalletBindingStatus extends WalletStatus {
  chainId?: typeof POLYGON_AMOY_CHAIN_ID | number;
  verifiedAt?: ISODateTime;
  bindingPolicy: "one_wallet_per_player";
  optionalForCoreGame: true;
}

export interface SiweNonceRequest {
  address: string;
}

export interface SiweNonceResponse {
  nonce: string;
  domain: string;
  uri: string;
  chainId: typeof POLYGON_AMOY_CHAIN_ID;
  statement: string;
  issuedAt: ISODateTime;
  expiresAt: ISODateTime;
  message: string;
}

export interface SiweVerifyRequest {
  message: string;
  signature: string;
}

export interface SponsoredPurchaseTransaction {
  purpose: "purchase_quote";
  quoteId: string;
  walletAddress: string;
  to: string;
  data: `0x${string}`;
  valueWei: string;
  chainId: typeof POLYGON_AMOY_CHAIN_ID;
  expiresAt: ISODateTime;
}

export function isValidEvmAddress(address: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(address);
}

export function isValidSignatureHex(signature: string): boolean {
  return /^0x[0-9a-fA-F]{130,}$/.test(signature);
}

const FORBIDDEN_WALLET_KEYS = [
  "privateKey",
  "seedPhrase",
  "mnemonic",
  "playerId",
  "verified",
] as const;

export function validateSiweNonceRequest(
  payload: unknown,
): { valid: true; data: SiweNonceRequest } | { valid: false; error: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { valid: false, error: "Request body must be a JSON object" };
  }
  const record = payload as Record<string, unknown>;
  for (const key of FORBIDDEN_WALLET_KEYS) {
    if (key in record) {
      return {
        valid: false,
        error: `Forbidden sensitive or server-owned field: ${key}`,
      };
    }
  }

  if (
    typeof record.address !== "string" ||
    !isValidEvmAddress(record.address)
  ) {
    return {
      valid: false,
      error: "address must be a valid 20-byte hex EVM address",
    };
  }
  return { valid: true, data: { address: record.address } };
}

export function validateSiweVerifyRequest(
  payload: unknown,
): { valid: true; data: SiweVerifyRequest } | { valid: false; error: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { valid: false, error: "Request body must be a JSON object" };
  }
  const record = payload as Record<string, unknown>;
  for (const key of FORBIDDEN_WALLET_KEYS) {
    if (key in record) {
      return {
        valid: false,
        error: `Forbidden sensitive or server-owned field: ${key}`,
      };
    }
  }

  if (
    typeof record.message !== "string" ||
    record.message.trim().length < 20 ||
    record.message.length > 4096
  ) {
    return { valid: false, error: "SIWE message must be a non-empty string" };
  }

  if (
    typeof record.signature !== "string" ||
    !isValidSignatureHex(record.signature)
  ) {
    return {
      valid: false,
      error: "signature must be a valid hex EIP-191 signature",
    };
  }

  return {
    valid: true,
    data: {
      message: record.message,
      signature: record.signature,
    },
  };
}
