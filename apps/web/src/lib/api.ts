import {
  isApiError,
  isApiSuccess,
  type ApiSuccess,
} from "@frostbound/contracts";

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly requestId: string,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

let transport: typeof fetch | null = null;

/** Swaps the network transport for every API client. Used by Demo Mode. */
export function setApiTransport(next: typeof fetch | null): void {
  transport = next;
}

export async function requestApi<T>(
  path: string,
  options: RequestInit = {},
  fetcher: typeof fetch = transport ?? fetch,
  baseUrl: string = import.meta.env.VITE_API_BASE_URL ?? "",
): Promise<ApiSuccess<T>> {
  const url = new URL(path, baseUrl || window.location.origin);
  const response = await fetcher(url, options);
  const payload: unknown = await response.json().catch(() => undefined);

  if (!response.ok) {
    if (isApiError(payload)) {
      throw new ApiRequestError(
        payload.error.message,
        payload.error.code,
        payload.requestId,
      );
    }
    throw new ApiRequestError(
      `Request failed with status ${response.status}`,
      "UNEXPECTED_RESPONSE",
      response.headers.get("x-request-id") ?? "unknown",
    );
  }

  if (!isApiSuccess<T>(payload)) {
    throw new ApiRequestError(
      "The server returned an invalid success response",
      "INVALID_RESPONSE",
      response.headers.get("x-request-id") ?? "unknown",
    );
  }
  return payload;
}

export type AuthenticatedApiRequest = <T>(
  path: string,
  options?: RequestInit,
) => Promise<T>;

export function createAuthenticatedApiRequest(options: {
  getToken: (forceRefresh?: boolean) => Promise<string>;
  fetcher?: typeof fetch;
  baseUrl?: string;
}): AuthenticatedApiRequest {
  return async function requestAuthenticated<T>(
    path: string,
    init: RequestInit = {},
  ): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const headers = new Headers(init.headers);
      headers.set(
        "authorization",
        `Bearer ${await options.getToken(attempt > 0)}`,
      );
      if (init.body) headers.set("content-type", "application/json");
      try {
        const response = await requestApi<T>(
          path,
          { ...init, headers },
          options.fetcher,
          options.baseUrl,
        );
        return response.data;
      } catch (error) {
        if (
          attempt === 0 &&
          error instanceof ApiRequestError &&
          error.code === "SESSION_EXPIRED"
        ) {
          continue;
        }
        throw error;
      }
    }
    throw new Error("Unreachable API retry state");
  };
}
