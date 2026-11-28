import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { isRetryable } from "@/server/google/retry";
import { ConflictError, NotFoundError } from "@/server/store/types";
import { NeedsConfirmationError, ValidationError } from "@/server/vault/errors";

export type ErrorCode =
  | "UNAUTHENTICATED"
  | "LOCKED"
  | "PIN_NOT_SET"
  | "FORBIDDEN"
  | "BAD_REQUEST"
  | "NOT_FOUND"
  | "CONFLICT"
  | "WRONG_PIN"
  | "SIGNED_OUT"
  | "NEEDS_CONFIRMATION"
  | "TOO_LARGE"
  | "PIN_REQUIRED"
  | "UNAVAILABLE"
  | "INTERNAL";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: ErrorCode,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function jsonError(status: number, code: ErrorCode, message: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: { code, message, ...extra } }, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Wraps a route handler: maps known errors to JSON responses and never leaks internals.
 * Unknown errors are logged by name only (messages may contain user data).
 */
export function route<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err instanceof ApiError) return jsonError(err.status, err.code, err.message, err.extra);
      if (err instanceof ZodError) {
        // Zod messages come from our schemas, never from user input, so they're safe to show.
        const issue = err.issues[0];
        const field = issue?.path.join(".");
        return jsonError(400, "BAD_REQUEST", issue ? issue.message : "Invalid input", field ? { field } : {});
      }
      if (err instanceof ValidationError) return jsonError(400, "BAD_REQUEST", err.message);
      if (err instanceof NeedsConfirmationError) return jsonError(422, "NEEDS_CONFIRMATION", err.message, { warnings: err.warnings });
      if (err instanceof NotFoundError) return jsonError(404, "NOT_FOUND", "Not found");
      if (err instanceof ConflictError) {
        return jsonError(409, "CONFLICT", "This was changed somewhere else (another tab or device). Reload and try again.");
      }
      if (isRetryable(err)) {
        console.error(`google busy ${(err as Error)?.name ?? "error"}`);
        return jsonError(503, "UNAVAILABLE", "Google is busy right now. Wait a minute and try again.");
      }
      const id = crypto.randomUUID();
      console.error(`[${id}] unhandled ${(err as Error)?.name ?? "error"}`);
      return jsonError(500, "INTERNAL", `Something went wrong (ref ${id.slice(0, 8)})`);
    }
  };
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ApiError(400, "BAD_REQUEST", "Expected a JSON body");
  }
}
