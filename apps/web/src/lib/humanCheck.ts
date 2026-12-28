/**
 * Cloudflare Turnstile: a free check, invisible for most people, that tells a
 * person from an automated browser. It only runs when a site key is set
 * (VITE_TURNSTILE_SITE_KEY); without one the website skips it.
 */
interface TurnstileApi {
  render(
    container: HTMLElement,
    options: {
      sitekey: string;
      appearance?: "always" | "execute" | "interaction-only";
      callback: (token: string) => void;
      "error-callback"?: () => void;
      "timeout-callback"?: () => void;
    },
  ): string;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js";
let loading: Promise<TurnstileApi | undefined> | null = null;

function load(): Promise<TurnstileApi | undefined> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => {
      loading = null;
      resolve(undefined);
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** A fresh token, or nothing when the check is off or could not run. */
export async function requestHumanToken(
  timeoutMs = 30_000,
): Promise<string | undefined> {
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;
  if (!siteKey || typeof window === "undefined") return undefined;
  const turnstile = await load();
  if (!turnstile) return undefined;
  return new Promise((resolve) => {
    const holder = document.createElement("div");
    holder.style.cssText = "position:fixed;bottom:1rem;left:1rem;z-index:2000";
    document.body.appendChild(holder);
    const state: { widget?: string } = {};
    const finish = (token?: string) => {
      clearTimeout(timer);
      if (state.widget) turnstile.remove(state.widget);
      holder.remove();
      resolve(token);
    };
    const timer = setTimeout(() => finish(undefined), timeoutMs);
    state.widget = turnstile.render(holder, {
      sitekey: siteKey,
      appearance: "interaction-only",
      callback: (token) => finish(token),
      "error-callback": () => finish(undefined),
      "timeout-callback": () => finish(undefined),
    });
  });
}
