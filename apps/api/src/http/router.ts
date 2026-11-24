import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { ApiError, ApiSuccess } from "@frostbound/contracts";

const MAX_JSON_BODY_BYTES = 64 * 1024;

export class ApiRouteError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiRouteError";
  }
}

export function requestIdFor(request: IncomingMessage): string {
  const supplied = request.headers["x-request-id"]?.toString();
  return supplied && /^[A-Za-z0-9._:-]{1,128}$/.test(supplied)
    ? supplied
    : `req_${randomUUID()}`;
}

export function sendJson(
  response: ServerResponse,
  status: number,
  body: ApiSuccess<unknown> | ApiError,
): void {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(body));
}

export function sendSuccess<T>(
  response: ServerResponse,
  requestId: string,
  data: T,
  status = 200,
): void {
  sendJson(response, status, { data, requestId });
}

export function sendError(
  response: ServerResponse,
  requestId: string,
  error: ApiRouteError,
): void {
  sendJson(response, error.status, {
    error: {
      code: error.code,
      message: error.message,
      ...(error.details !== undefined ? { details: error.details } : {}),
    },
    requestId,
  });
}

export async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buffer.length;
    if (totalBytes > MAX_JSON_BODY_BYTES) {
      throw new ApiRouteError(
        413,
        "PAYLOAD_TOO_LARGE",
        "Request body exceeds 64 KB limit",
      );
    }
    chunks.push(buffer);
  }

  if (chunks.length === 0) {
    return {};
  }

  const raw = Buffer.concat(chunks).toString("utf-8").trim();
  if (!raw) {
    return {};
  }

  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new ApiRouteError(400, "INVALID_JSON", "Malformed JSON request body");
  }
}

export interface RouteContext {
  request: IncomingMessage;
  response: ServerResponse;
  requestId: string;
  url: URL;
}

export type RouteHandler = (ctx: RouteContext) => Promise<void> | void;
