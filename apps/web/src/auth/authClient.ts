/** A signed-in user as far as the app needs: something that yields tokens. */
export interface AuthUser {
  getIdToken(forceRefresh?: boolean): Promise<string>;
}

/**
 * The browser's view of the auth provider. The app depends on this interface
 * rather than Firebase directly so the session logic can be tested with a fake
 * and the provider can be swapped without touching screens.
 */
export interface AuthClient {
  /** Calls `listener` with the restored user (or null) and on every change. */
  onUserChanged(listener: (user: AuthUser | null) => void): () => void;
  /** Emails a passwordless sign-in link, which also verifies the address. */
  sendSignInLink(email: string): Promise<void>;
  isSignInLink(url: string): boolean;
  completeSignIn(email: string, url: string): Promise<void>;
  signOut(): Promise<void>;
}
