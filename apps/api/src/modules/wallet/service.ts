import { randomBytes } from "node:crypto";
import {
  POLYGON_AMOY_CHAIN_ID,
  validateSiweNonceRequest,
  validateSiweVerifyRequest,
  type PlayerId,
  type SiweNonceResponse,
  type WalletBindingStatus,
} from "@frostbound/contracts";
import { getAddress, verifyMessage } from "viem";
import { createSiweMessage, parseSiweMessage } from "viem/siwe";
import { ApiRouteError } from "../../http/router.js";

interface NonceRecord {
  nonce: string;
  playerId: PlayerId;
  address: `0x${string}`;
  domain: string;
  uri: string;
  chainId: typeof POLYGON_AMOY_CHAIN_ID;
  issuedAtMs: number;
  expiresAtMs: number;
  consumed: boolean;
}

interface VerifiedWalletRecord {
  playerId: PlayerId;
  address: `0x${string}`;
  chainId: typeof POLYGON_AMOY_CHAIN_ID;
  verifiedAt: string;
}

export interface WalletServiceConfig {
  appOrigin?: string;
  nonceTtlMs?: number;
}

const DEFAULT_NONCE_TTL_MS = 5 * 60 * 1000;

export class WalletService {
  private readonly domain: string;
  private readonly uri: string;
  private readonly nonceTtlMs: number;
  private readonly nonces = new Map<string, NonceRecord>();
  private readonly walletByPlayer = new Map<PlayerId, VerifiedWalletRecord>();
  private readonly playerByAddress = new Map<string, PlayerId>();

  constructor(config: WalletServiceConfig = {}) {
    const appOrigin =
      config.appOrigin ?? process.env.APP_ORIGIN ?? "http://localhost:5173";
    const parsed = new URL(appOrigin);
    this.domain = parsed.host;
    this.uri = parsed.origin;
    this.nonceTtlMs = config.nonceTtlMs ?? DEFAULT_NONCE_TTL_MS;
  }

  issueNonce(
    playerId: PlayerId,
    rawBody: unknown,
    now: Date = new Date(),
  ): SiweNonceResponse {
    const validation = validateSiweNonceRequest(rawBody);
    if (!validation.valid) {
      throw new ApiRouteError(400, "VALIDATION_ERROR", validation.error);
    }

    const checksummedAddress = getAddress(validation.data.address);
    const existingOwner = this.playerByAddress.get(
      checksummedAddress.toLowerCase(),
    );
    if (existingOwner && existingOwner !== playerId) {
      throw new ApiRouteError(
        409,
        "WALLET_ALREADY_LINKED",
        "This wallet address is already verified for another participant",
      );
    }

    const nonce = randomBytes(16).toString("hex");
    const issuedAt = new Date(now.getTime());
    const expiresAt = new Date(now.getTime() + this.nonceTtlMs);
    const statement =
      "Sign in to verify wallet ownership for FROSTBOUND on Polygon Amoy. This signature proves wallet control only and does not authorize any payment or token transfer.";

    const message = createSiweMessage({
      address: checksummedAddress,
      chainId: POLYGON_AMOY_CHAIN_ID,
      domain: this.domain,
      nonce,
      uri: this.uri,
      version: "1",
      statement,
      issuedAt,
      expirationTime: expiresAt,
    });

    this.nonces.set(nonce, {
      nonce,
      playerId,
      address: checksummedAddress,
      domain: this.domain,
      uri: this.uri,
      chainId: POLYGON_AMOY_CHAIN_ID,
      issuedAtMs: issuedAt.getTime(),
      expiresAtMs: expiresAt.getTime(),
      consumed: false,
    });

    return {
      nonce,
      domain: this.domain,
      uri: this.uri,
      chainId: POLYGON_AMOY_CHAIN_ID,
      statement,
      issuedAt: issuedAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      message,
    };
  }

  async verifySiwe(
    playerId: PlayerId,
    rawBody: unknown,
    now: Date = new Date(),
  ): Promise<WalletBindingStatus> {
    const validation = validateSiweVerifyRequest(rawBody);
    if (!validation.valid) {
      throw new ApiRouteError(400, "VALIDATION_ERROR", validation.error);
    }

    const { message, signature } = validation.data;
    const parsed = parseSiweMessage(message);

    if (
      !parsed.nonce ||
      !parsed.address ||
      !parsed.domain ||
      !parsed.uri ||
      parsed.chainId === undefined
    ) {
      throw new ApiRouteError(
        400,
        "INVALID_SIWE_MESSAGE",
        "SIWE message is missing required EIP-4361 fields",
      );
    }

    if (parsed.chainId !== POLYGON_AMOY_CHAIN_ID) {
      throw new ApiRouteError(
        400,
        "WRONG_CHAIN",
        `SIWE message must target Polygon Amoy (chainId ${POLYGON_AMOY_CHAIN_ID})`,
      );
    }

    if (parsed.domain !== this.domain) {
      throw new ApiRouteError(
        400,
        "WRONG_DOMAIN",
        "SIWE message domain does not match application domain",
      );
    }

    if (!parsed.uri.startsWith(this.uri)) {
      throw new ApiRouteError(
        400,
        "WRONG_URI",
        "SIWE message URI does not match application origin",
      );
    }

    const nonceRecord = this.nonces.get(parsed.nonce);
    if (!nonceRecord || nonceRecord.playerId !== playerId) {
      throw new ApiRouteError(
        401,
        "INVALID_SIWE_NONCE",
        "Unknown or mismatched SIWE nonce",
      );
    }

    if (nonceRecord.consumed) {
      throw new ApiRouteError(
        409,
        "SIWE_NONCE_REPLAYED",
        "SIWE nonce has already been used",
      );
    }

    const nowMs = now.getTime();
    if (
      nowMs > nonceRecord.expiresAtMs ||
      (parsed.expirationTime && parsed.expirationTime.getTime() < nowMs)
    ) {
      nonceRecord.consumed = true;
      throw new ApiRouteError(
        401,
        "SIWE_NONCE_EXPIRED",
        "SIWE challenge has expired; request a new nonce",
      );
    }

    if (parsed.notBefore && parsed.notBefore.getTime() > nowMs) {
      throw new ApiRouteError(
        400,
        "SIWE_NOT_YET_VALID",
        "SIWE message notBefore is in the future",
      );
    }

    const checksummed = getAddress(parsed.address);
    if (checksummed !== nonceRecord.address) {
      throw new ApiRouteError(
        400,
        "ADDRESS_MISMATCH",
        "SIWE message address does not match nonce challenge",
      );
    }

    // Consume nonce atomically before async signature verification to block concurrent replays.
    nonceRecord.consumed = true;

    let signatureValid = false;
    try {
      signatureValid = await verifyMessage({
        address: checksummed,
        message,
        signature: signature as `0x${string}`,
      });
    } catch {
      signatureValid = false;
    }

    if (!signatureValid) {
      throw new ApiRouteError(
        401,
        "INVALID_SIWE_SIGNATURE",
        "SIWE signature verification failed",
      );
    }

    const existingOwner = this.playerByAddress.get(checksummed.toLowerCase());
    if (existingOwner && existingOwner !== playerId) {
      throw new ApiRouteError(
        409,
        "WALLET_ALREADY_LINKED",
        "This wallet address is already bound to another participant",
      );
    }

    const currentBinding = this.walletByPlayer.get(playerId);
    if (currentBinding && currentBinding.address !== checksummed) {
      throw new ApiRouteError(
        409,
        "WALLET_CHANGE_REQUIRES_RECOVERY",
        "A verified wallet is already bound to this player; use organizer recovery or re-authenticated wallet change",
      );
    }

    const verifiedAt = now.toISOString();
    this.walletByPlayer.set(playerId, {
      playerId,
      address: checksummed,
      chainId: POLYGON_AMOY_CHAIN_ID,
      verifiedAt,
    });
    this.playerByAddress.set(checksummed.toLowerCase(), playerId);

    return this.getStatus(playerId);
  }

  getStatus(playerId: PlayerId): WalletBindingStatus {
    const binding = this.walletByPlayer.get(playerId);
    if (!binding) {
      return {
        connected: false,
        verified: false,
        bindingPolicy: "one_wallet_per_player",
        optionalForCoreGame: true,
      };
    }
    return {
      connected: true,
      verified: true,
      address: binding.address,
      chainId: binding.chainId,
      verifiedAt: binding.verifiedAt,
      bindingPolicy: "one_wallet_per_player",
      optionalForCoreGame: true,
    };
  }
}
