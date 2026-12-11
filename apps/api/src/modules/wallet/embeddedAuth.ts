import {
  createHash,
  createPrivateKey,
  createPublicKey,
  randomUUID,
} from "node:crypto";
import { importPKCS8, SignJWT, type JWK } from "jose";
import type { PlayerId } from "@frostbound/contracts";

const TOKEN_TTL_SECONDS = 5 * 60;
const PRIVATE_JWK_FIELDS = ["d", "p", "q", "dp", "dq", "qi", "oth"];

export interface EmbeddedWalletAuthConfig {
  issuer: string;
  audience: string;
  privateKeyPem: string;
}

export interface EmbeddedWalletToken {
  token: string;
  expiresAt: string;
}

export class EmbeddedWalletAuthService {
  readonly issuer: string;
  readonly audience: string;
  readonly jwks: { keys: JWK[] };
  private readonly signingKey: ReturnType<typeof importPKCS8>;
  private readonly keyId: string;

  constructor(
    config: EmbeddedWalletAuthConfig,
    private readonly now: () => Date = () => new Date(),
  ) {
    const privateKeyPem = config.privateKeyPem.replace(/\\n/g, "\n");
    const privateKey = createPrivateKey(privateKeyPem);
    if (privateKey.asymmetricKeyType !== "rsa") {
      throw new Error("Embedded wallet auth requires an RSA private key");
    }
    const publicJwk = createPublicKey(privateKeyPem).export({
      format: "jwk",
    }) as JWK;
    for (const field of PRIVATE_JWK_FIELDS) {
      if (field in publicJwk) {
        throw new Error(
          "Embedded wallet JWKS must not contain private key material",
        );
      }
    }

    this.issuer = config.issuer;
    this.audience = config.audience;
    this.keyId = createHash("sha256")
      .update(
        `${publicJwk.kty}:${publicJwk.n ?? publicJwk.x ?? ""}:${publicJwk.e ?? publicJwk.y ?? ""}`,
      )
      .digest("base64url")
      .slice(0, 24);
    this.jwks = {
      keys: [
        {
          ...publicJwk,
          alg: "RS256",
          use: "sig",
          kid: this.keyId,
        },
      ],
    };
    this.signingKey = importPKCS8(privateKeyPem, "RS256");
  }

  async issue(playerId: PlayerId): Promise<EmbeddedWalletToken> {
    const issuedAt = this.now();
    const expiresAt = new Date(issuedAt.getTime() + TOKEN_TTL_SECONDS * 1000);
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "RS256", typ: "JWT", kid: this.keyId })
      .setIssuer(this.issuer)
      .setAudience(this.audience)
      .setSubject(playerId)
      .setIssuedAt(Math.floor(issuedAt.getTime() / 1000))
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
      .setJti(randomUUID())
      .sign(await this.signingKey);

    return { token, expiresAt: expiresAt.toISOString() };
  }
}

export function embeddedWalletAuthFromEnv(
  env: NodeJS.ProcessEnv,
): EmbeddedWalletAuthService | undefined {
  const privateKeyPem = env.PRIVY_JWT_PRIVATE_KEY?.trim();
  const issuer = env.PRIVY_JWT_ISSUER?.trim();
  const audience = env.PRIVY_JWT_AUDIENCE?.trim();
  if (!privateKeyPem && !issuer && !audience) return undefined;
  if (!privateKeyPem || !issuer || !audience) {
    throw new Error(
      "PRIVY_JWT_PRIVATE_KEY, PRIVY_JWT_ISSUER, and PRIVY_JWT_AUDIENCE must be configured together",
    );
  }
  return new EmbeddedWalletAuthService({
    privateKeyPem,
    issuer,
    audience,
  });
}
