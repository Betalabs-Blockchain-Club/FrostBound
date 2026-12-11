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
import type { Pool } from "pg";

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
  pool?: Pool | undefined;
}

const DEFAULT_NONCE_TTL_MS = 5 * 60 * 1000;

export class WalletService {
  private readonly domain: string;
  private readonly uri: string;
  private readonly nonceTtlMs: number;
  private readonly nonces = new Map<string, NonceRecord>();
  private readonly walletByPlayer = new Map<PlayerId, VerifiedWalletRecord>();
  private readonly playerByAddress = new Map<string, PlayerId>();
  private readonly pool: Pool | undefined;

  constructor(config: WalletServiceConfig = {}) {
    const appOrigin =
      config.appOrigin ?? process.env.APP_ORIGIN ?? "http://localhost:5173";
    const parsed = new URL(appOrigin);
    this.domain = parsed.host;
    this.uri = parsed.origin;
    this.nonceTtlMs = config.nonceTtlMs ?? DEFAULT_NONCE_TTL_MS;
    this.pool = config.pool;
  }

  async initialize(): Promise<void> {
    if (!this.pool) return;
    const [nonces, bindings] = await Promise.all([
      this.pool.query<{
        nonce: string;
        player_id: string;
        address: `0x${string}`;
        domain: string;
        uri: string;
        chain_id: typeof POLYGON_AMOY_CHAIN_ID;
        issued_at: Date;
        expires_at: Date;
        consumed_at: Date | null;
      }>(
        `SELECT nonce, player_id, address, domain, uri, chain_id, issued_at,
                expires_at, consumed_at
         FROM siwe_nonces`,
      ),
      this.pool.query<{
        player_id: string;
        address: `0x${string}`;
        chain_id: typeof POLYGON_AMOY_CHAIN_ID;
        verified_at: Date;
      }>(
        "SELECT player_id, address, chain_id, verified_at FROM wallet_bindings",
      ),
    ]);

    this.nonces.clear();
    for (const row of nonces.rows) {
      this.nonces.set(row.nonce, {
        nonce: row.nonce,
        playerId: row.player_id,
        address: row.address,
        domain: row.domain,
        uri: row.uri,
        chainId: row.chain_id,
        issuedAtMs: row.issued_at.getTime(),
        expiresAtMs: row.expires_at.getTime(),
        consumed: row.consumed_at !== null,
      });
    }

    this.walletByPlayer.clear();
    this.playerByAddress.clear();
    for (const row of bindings.rows) {
      const record: VerifiedWalletRecord = {
        playerId: row.player_id,
        address: row.address,
        chainId: row.chain_id,
        verifiedAt: row.verified_at.toISOString(),
      };
      this.walletByPlayer.set(row.player_id, record);
      this.playerByAddress.set(row.address.toLowerCase(), row.player_id);
    }
  }

  async issueNonce(
    playerId: PlayerId,
    rawBody: unknown,
    now: Date = new Date(),
  ): Promise<SiweNonceResponse> {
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

    const record = {
      nonce,
      playerId,
      address: checksummedAddress,
      domain: this.domain,
      uri: this.uri,
      chainId: POLYGON_AMOY_CHAIN_ID,
      issuedAtMs: issuedAt.getTime(),
      expiresAtMs: expiresAt.getTime(),
      consumed: false,
    };
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO siwe_nonces
           (nonce, player_id, address, domain, uri, chain_id, issued_at, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          nonce,
          playerId,
          checksummedAddress,
          this.domain,
          this.uri,
          POLYGON_AMOY_CHAIN_ID,
          issuedAt,
          expiresAt,
        ],
      );
    }
    this.nonces.set(nonce, record);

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
      if (this.pool) {
        const consumed = await this.pool.query(
          `UPDATE siwe_nonces SET consumed_at = $3
           WHERE nonce = $1 AND player_id = $2 AND consumed_at IS NULL`,
          [parsed.nonce, playerId, now],
        );
        if (consumed.rowCount === 0) {
          throw new ApiRouteError(
            409,
            "SIWE_NONCE_REPLAYED",
            "SIWE nonce has already been used",
          );
        }
      }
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
    if (this.pool) {
      const consumed = await this.pool.query(
        `UPDATE siwe_nonces SET consumed_at = $3
         WHERE nonce = $1 AND player_id = $2 AND consumed_at IS NULL
           AND expires_at >= $3`,
        [parsed.nonce, playerId, now],
      );
      if (consumed.rowCount === 0) {
        throw new ApiRouteError(
          409,
          "SIWE_NONCE_REPLAYED",
          "SIWE nonce has already been used",
        );
      }
    }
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
    if (this.pool) {
      try {
        await this.pool.query(
          `INSERT INTO wallet_bindings (player_id, address, chain_id, verified_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (player_id) DO UPDATE
           SET address = wallet_bindings.address
           WHERE wallet_bindings.address = EXCLUDED.address`,
          [playerId, checksummed, POLYGON_AMOY_CHAIN_ID, verifiedAt],
        );
        const binding = await this.pool.query<{ address: string }>(
          "SELECT address FROM wallet_bindings WHERE player_id = $1",
          [playerId],
        );
        if (binding.rows[0]?.address !== checksummed) {
          throw new ApiRouteError(
            409,
            "WALLET_CHANGE_REQUIRES_RECOVERY",
            "A verified wallet is already bound to this player; use organizer recovery or re-authenticated wallet change",
          );
        }
      } catch (error) {
        if (
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === "23505"
        ) {
          throw new ApiRouteError(
            409,
            "WALLET_ALREADY_LINKED",
            "This wallet address is already bound to another participant",
          );
        }
        throw error;
      }
    }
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
