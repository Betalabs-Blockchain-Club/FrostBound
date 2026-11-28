import type { Me, OnboardingInput, ProfileUpdate } from "@frostbound/contracts";
import { ApiRequestError, requestApi } from "../lib/api.js";

export interface PlayerApi {
  getMe(): Promise<Me>;
  completeOnboarding(input: OnboardingInput): Promise<Me>;
  updateProfile(update: ProfileUpdate): Promise<Me>;
}

export function createPlayerApi(options: {
  getToken: (forceRefresh: boolean) => Promise<string>;
  fetcher?: typeof fetch;
  baseUrl?: string;
}): PlayerApi {
  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const send = async (forceRefresh: boolean) => {
      const headers = new Headers(init.headers);
      headers.set(
        "authorization",
        `Bearer ${await options.getToken(forceRefresh)}`,
      );
      if (init.body) headers.set("content-type", "application/json");
      const result = await requestApi<T>(
        path,
        { ...init, headers },
        options.fetcher,
        options.baseUrl,
      );
      return result.data;
    };
    try {
      return await send(false);
    } catch (error) {
      // A cached token may have just expired; refresh once before giving up.
      if (error instanceof ApiRequestError && error.code === "SESSION_EXPIRED")
        return send(true);
      throw error;
    }
  }

  return {
    getMe: () => call<Me>("/v1/me"),
    completeOnboarding: (input) =>
      call<Me>("/v1/onboarding/complete", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    updateProfile: (update) =>
      call<Me>("/v1/me/profile", {
        method: "PATCH",
        body: JSON.stringify(update),
      }),
  };
}
