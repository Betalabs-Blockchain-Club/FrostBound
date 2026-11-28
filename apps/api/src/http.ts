import type { IncomingMessage, ServerResponse } from "node:http";
import type { ApiError, ApiSuccess } from "@frostbound/contracts";

/** A failure that maps directly onto the standard error envelope. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "HttpError";
  }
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

export function sendError(
  response: ServerResponse,
  error: HttpError,
  requestId: string,
): void {
  const body: ApiError = {
    error: {
      code: error.code,
      message: error.message,
      ...(error.details === undefined ? {} : { details: error.details }),
    },
    requestId,
  };
  sendJson(response, error.status, body);
}

const MAX_BODY_BYTES = 16 * 1024;

/** Reads a JSON object body, rejecting other content types and big bodies. */
export async function readJsonObject(
  request: IncomingMessage,
): Promise<Record<string, unknown>> {
  const type = request.headers["content-type"] ?? "";
  if (!/^application\/json\b/i.test(type))
    throw new HttpError(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      "Send the request body as JSON",
    );

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES)
      throw new HttpError(
        413,
        "PAYLOAD_TOO_LARGE",
        "Request body is too large",
      );
    chunks.push(chunk as Buffer);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Request body is not valid JSON",
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Request body must be an object",
    );
  return parsed as Record<string, unknown>;
}
