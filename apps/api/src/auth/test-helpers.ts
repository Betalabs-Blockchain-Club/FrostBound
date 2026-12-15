import {
  errors,
  generateKeyPair,
  jwtVerify,
  SignJWT,
  type CryptoKey,
  type JWTPayload,
} from "jose";
import type { DecodedFirebaseToken, VerifyIdToken } from "./tokens.js";

export const TEST_PROJECT_ID = "frostbound-test";

/** A throwaway RS256 key pair plus a token minter shaped like Firebase. */
export async function createTestIssuer() {
  const { publicKey, privateKey } = await generateKeyPair("RS256");

  /** Stands in for the Admin SDK: the same checks, against the test key. */
  const verifyIdToken: VerifyIdToken = async (token) => {
    try {
      const { payload } = await jwtVerify(token, publicKey, {
        issuer: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
        audience: TEST_PROJECT_ID,
        algorithms: ["RS256"],
        requiredClaims: ["exp", "iat", "sub"],
        clockTolerance: 5,
      });
      return { ...payload, uid: payload.sub } as DecodedFirebaseToken;
    } catch (error) {
      if (error instanceof errors.JWTExpired)
        throw Object.assign(new Error("expired"), {
          code: "auth/id-token-expired",
        });
      throw error;
    }
  };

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
      firebase: { sign_in_provider: "google.com" },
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

  return { verifyIdToken, mint };
}
