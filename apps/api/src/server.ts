import { randomUUID } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { ApiSuccess, AuthSession } from "@frostbound/contracts";
import { authenticateRequest, type AuthService } from "./auth/session.js";
import { HttpError, sendError, sendJson } from "./http.js";
import type { PlayerRepository } from "./players/repository.js";
import {
  completeOnboarding,
  getMe,
  getPublicPlayer,
  updateProfile,
  type PlayerRouteDeps,
} from "./players/routes.js";

export interface ApiServerOptions {
  /** Omit to run without auth (local dev only); auth routes then return 503. */
  auth?: AuthService | undefined;
  /** Player storage; player routes return 503 without it. */
  players?: PlayerRepository | undefined;
  /** Browser origin allowed to call the API cross-origin (APP_ORIGIN). */
  allowedOrigin?: string | undefined;
  now?: () => Date;
}

function requestIdFor(request: IncomingMessage): string {
  const supplied = request.headers["x-request-id"]?.toString();
  return supplied && /^[A-Za-z0-9._:-]{1,128}$/.test(supplied)
    ? supplied
    : `req_${randomUUID()}`;
}

function applyCors(
  request: IncomingMessage,
  response: ServerResponse,
  allowedOrigin: string | undefined,
): void {
  const origin = request.headers.origin;
  if (!allowedOrigin || origin !== allowedOrigin) return;
  response.setHeader("access-control-allow-origin", origin);
  response.setHeader("vary", "Origin");
  response.setHeader(
    "access-control-allow-headers",
    "authorization, content-type, x-request-id",
  );
  response.setHeader("access-control-allow-methods", "GET, POST, PATCH");
  response.setHeader("access-control-expose-headers", "x-request-id");
  response.setHeader("access-control-max-age", "600");
}

const notConfigured = () =>
  new HttpError(
    503,
    "AUTH_NOT_CONFIGURED",
    "Sign-in is not available right now",
  );

const PUBLIC_PLAYER_PATH = /^\/v1\/players\/([A-Za-z0-9_-]{1,64})\/public$/;

async function route(
  request: IncomingMessage,
  options: ApiServerOptions,
): Promise<{ status: number; data: unknown }> {
  const method = request.method ?? "GET";
  const path = new URL(request.url ?? "/", "http://localhost").pathname;

  if (method === "GET" && path === "/health")
    return { status: 200, data: { status: "ok" } };

  if (path.startsWith("/v1/")) {
    if (!options.auth) throw notConfigured();
    const auth = options.auth;

    if (method === "GET" && path === "/v1/auth/session") {
      const result = await authenticateRequest(request, auth);
      if (!result.ok) {
        const { status, code, message } = result.failure;
        throw new HttpError(status, code, message);
      }
      // Deliberately contains no email, uid or allowlist data.
      const data: AuthSession = {
        authenticated: true,
        eligibilityStatus: "eligible",
      };
      return { status: 200, data };
    }

    if (!options.players) throw notConfigured();
    const deps: PlayerRouteDeps = {
      auth,
      players: options.players,
      ...(options.now ? { now: options.now } : {}),
    };

    if (method === "GET" && path === "/v1/me")
      return { status: 200, data: await getMe(request, deps) };
    if (method === "POST" && path === "/v1/onboarding/complete")
      return { status: 200, data: await completeOnboarding(request, deps) };
    if (method === "PATCH" && path === "/v1/me/profile")
      return { status: 200, data: await updateProfile(request, deps) };
    const publicMatch = method === "GET" && PUBLIC_PLAYER_PATH.exec(path);
    if (publicMatch && publicMatch[1])
      return {
        status: 200,
        data: await getPublicPlayer(request, publicMatch[1], deps),
      };
  }

  throw new HttpError(404, "NOT_FOUND", "Route not found");
}

export function createApiServer(options: ApiServerOptions = {}): Server {
  return createServer((request, response) => {
    const requestId = requestIdFor(request);
    response.setHeader("x-request-id", requestId);
    applyCors(request, response, options.allowedOrigin);

    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.url?.startsWith("/v1/"))
      response.setHeader("cache-control", "no-store");

    route(request, options)
      .then(({ status, data }) => {
        const body: ApiSuccess<unknown> = { data, requestId };
        sendJson(response, status, body);
      })
      .catch((error: unknown) => {
        if (response.headersSent) {
          response.end();
          return;
        }
        sendError(
          response,
          error instanceof HttpError
            ? error
            : new HttpError(500, "INTERNAL_ERROR", "Something went wrong"),
          requestId,
        );
      });
  });
}
