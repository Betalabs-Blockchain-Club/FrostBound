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
  /** Opens the Google account chooser. */
  signInWithGoogle(): Promise<void>;
  signOut(): Promise<void>;
}
