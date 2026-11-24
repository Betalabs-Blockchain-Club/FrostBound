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

export async function requestApi<T>(
  path: string,
  options: RequestInit = {},
  fetcher: typeof fetch = fetch,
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
