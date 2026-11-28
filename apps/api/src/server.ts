import { randomUUID } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { ApiError, ApiSuccess, AuthSession } from "@frostbound/contracts";
import { authenticateRequest, type AuthService } from "./auth/session.js";

export interface ApiServerOptions {
  /** Omit to run without auth (local dev only); auth routes then return 503. */
  auth?: AuthService | undefined;
}

function requestIdFor(request: IncomingMessage): string {
  const supplied = request.headers["x-request-id"]?.toString();
  return supplied && /^[A-Za-z0-9._:-]{1,128}$/.test(supplied)
    ? supplied
    : `req_${randomUUID()}`;
}

function sendJson(
  response: ServerResponse,
  status: number,
  body: ApiSuccess<unknown> | ApiError,
): void {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(body));
}

function sendError(
  response: ServerResponse,
  status: number,
  code: string,
  message: string,
  requestId: string,
): void {
  sendJson(response, status, { error: { code, message }, requestId });
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  requestId: string,
  options: ApiServerOptions,
): Promise<void> {
  if (request.method === "GET" && request.url === "/health") {
    const body: ApiSuccess<{ status: "ok" }> = {
      data: { status: "ok" },
      requestId,
    };
    sendJson(response, 200, body);
    return;
  }

  if (request.method === "GET" && request.url === "/v1/auth/session") {
    response.setHeader("cache-control", "no-store");
    if (!options.auth) {
      sendError(
        response,
        503,
        "AUTH_NOT_CONFIGURED",
        "Sign-in is not available right now",
        requestId,
      );
      return;
    }
    const result = await authenticateRequest(request, options.auth);
    if (!result.ok) {
      const { status, code, message } = result.failure;
      sendError(response, status, code, message, requestId);
      return;
    }
    // Deliberately contains no email, uid or allowlist data.
    const body: ApiSuccess<AuthSession> = {
      data: { authenticated: true, eligibilityStatus: "eligible" },
      requestId,
    };
    sendJson(response, 200, body);
    return;
  }

  sendError(response, 404, "NOT_FOUND", "Route not found", requestId);
}

export function createApiServer(options: ApiServerOptions = {}): Server {
  return createServer((request, response) => {
    const requestId = requestIdFor(request);
    response.setHeader("x-request-id", requestId);
    handleRequest(request, response, requestId, options).catch(() => {
      if (!response.headersSent)
        sendError(
          response,
          500,
          "INTERNAL_ERROR",
          "Something went wrong",
          requestId,
        );
      else response.end();
    });
  });
}
