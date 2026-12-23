/**
 * Grants the `admin` staff role by setting the Firebase custom claim
 * `frostbound_roles`, which the API reads from the verified ID token. The
 * claim is set only on a real Google account whose address Google has
 * verified and which is listed in AUTH_ADMIN_EMAILS; nothing a client sends
 * can do this. Other claims, and other users, are left alone.
 */
export interface ProvisioningAuth {
  getUserByEmail(email: string): Promise<{
    uid: string;
    email?: string;
    emailVerified: boolean;
    disabled: boolean;
    providerData: { providerId: string }[];
    customClaims?: Record<string, unknown> | undefined;
  }>;
  setCustomUserClaims(
    uid: string,
    claims: Record<string, unknown>,
  ): Promise<void>;
}

export interface ProvisioningResult {
  email: string;
  uid: string;
  applied: boolean;
  alreadyAdmin: boolean;
  /** One line for an audit log; contains no secrets. */
  audit: {
    action: "grant_admin_claim";
    target: string;
    timestamp: string;
    applied: boolean;
  };
}

export class ProvisioningError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProvisioningError";
  }
}

export async function provisionAdmin(options: {
  auth: ProvisioningAuth;
  email: string;
  /** AUTH_ADMIN_EMAILS: the addresses that may ever hold admin. */
  allowedAdminEmails: readonly string[];
  apply: boolean;
  now?: () => Date;
}): Promise<ProvisioningResult> {
  const email = options.email.trim().toLowerCase();
  const allowed = options.allowedAdminEmails.map((e) => e.trim().toLowerCase());
  if (!allowed.includes(email))
    throw new ProvisioningError(
      "That address is not in AUTH_ADMIN_EMAILS, so it cannot be made an admin.",
    );
  let user;
  try {
    user = await options.auth.getUserByEmail(email);
  } catch (error) {
    // Only a genuine "no such user" means the person has not signed in yet.
    // Credential, permission, project or network failures must not be
    // reported that way, or they send you looking in the wrong place.
    const code = (error as { code?: unknown }).code;
    if (code === "auth/user-not-found")
      throw new ProvisioningError(
        "No Firebase user has that address in this project: sign in with Google once first.",
      );
    throw new ProvisioningError(
      `Could not query Firebase Auth (${typeof code === "string" ? code : "no error code"}). ` +
        "Check the Admin credentials (GOOGLE_APPLICATION_CREDENTIALS) and that they belong to the same project as AUTH_FIREBASE_PROJECT_ID.",
    );
  }
  if (user.email?.toLowerCase() !== email)
    throw new ProvisioningError("Firebase returned a different address.");
  if (!user.emailVerified)
    throw new ProvisioningError("Google has not verified that address.");
  if (user.disabled) throw new ProvisioningError("That account is disabled.");
  if (!user.providerData.some((p) => p.providerId === "google.com"))
    throw new ProvisioningError("That account does not sign in with Google.");

  const roles = Array.isArray(user.customClaims?.frostbound_roles)
    ? (user.customClaims!.frostbound_roles as unknown[])
    : [];
  const alreadyAdmin = roles.includes("admin");
  if (options.apply && !alreadyAdmin)
    await options.auth.setCustomUserClaims(user.uid, {
      ...user.customClaims,
      frostbound_roles: [...new Set([...roles, "admin"])],
    });
  return {
    email,
    uid: user.uid,
    applied: options.apply && !alreadyAdmin,
    alreadyAdmin,
    audit: {
      action: "grant_admin_claim",
      target: email,
      timestamp: (options.now?.() ?? new Date()).toISOString(),
      applied: options.apply && !alreadyAdmin,
    },
  };
}
