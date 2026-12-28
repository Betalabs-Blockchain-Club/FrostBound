import type { HumanCheck } from "./routes.js";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Asks Cloudflare whether a Turnstile token is genuine. A network fault or a
 * slow answer counts as "not verified", so the player can simply try again.
 */
export function turnstileCheck(
  secret: string,
  fetcher: typeof fetch = fetch,
): HumanCheck {
  return {
    async verify(token) {
      try {
        const response = await fetcher(VERIFY_URL, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ secret, response: token }).toString(),
          signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) return false;
        const result = (await response.json()) as { success?: boolean };
        return result.success === true;
      } catch {
        return false;
      }
    },
  };
}
