import { randomUUID } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { ApiError, ApiSuccess } from "@frostbound/contracts";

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

export function createApiServer(): Server {
  return createServer((request, response) => {
    const requestId = requestIdFor(request);
    response.setHeader("x-request-id", requestId);
    if (request.method === "GET" && request.url === "/health") {
      const body: ApiSuccess<{ status: "ok" }> = {
        data: { status: "ok" },
        requestId,
      };
      sendJson(response, 200, body);
      return;
    }

    const body: ApiError = {
      error: { code: "NOT_FOUND", message: "Route not found" },
      requestId,
    };
    sendJson(response, 404, body);
  });
}
