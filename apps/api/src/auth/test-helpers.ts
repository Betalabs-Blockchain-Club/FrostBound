import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type CryptoKey,
  type JWTPayload,
} from "jose";

export const TEST_PROJECT_ID = "frostbound-test";

/** A throwaway RS256 key pair plus a token minter shaped like Firebase. */
export async function createTestIssuer() {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = {
    ...(await exportJWK(publicKey)),
    kid: "test-key",
    alg: "RS256",
  };
  const keys = createLocalJWKSet({ keys: [jwk] });

  async function mint(
    claims: JWTPayload = {},
    options: {
      key?: CryptoKey;
      issuer?: string;
      audience?: string;
      expiresAt?: number;
      subject?: string;
    } = {},
  ): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({
      email: "snow@college.edu",
      email_verified: true,
      ...claims,
    })
      .setProtectedHeader({ alg: "RS256", kid: "test-key" })
      .setIssuer(
        options.issuer ?? `https://securetoken.google.com/${TEST_PROJECT_ID}`,
      )
      .setAudience(options.audience ?? TEST_PROJECT_ID)
      .setSubject(options.subject ?? "uid_snow")
      .setIssuedAt(now - 60)
      .setExpirationTime(options.expiresAt ?? now + 3600)
      .sign(options.key ?? privateKey);
  }

  return { keys, mint };
}
