import { DrizzleQueryError } from "drizzle-orm/errors";
import type { ErrorRequestHandler } from "express";
import type { Logger } from "../lib/logger.ts";
import { ApiError } from "../lib/errors.ts";
import { isApiError } from "./validation.ts";

/** Errors Express raises while it reads a request body. */
function fromBodyParser(error: unknown): ApiError | null {
  if (!(error instanceof Error) || !("type" in error)) return null;
  switch (error.type) {
    case "entity.parse.failed":
      return new ApiError(
        400,
        "invalid_json",
        "The request is not valid JSON.",
      );
    case "entity.too.large":
      return new ApiError(413, "too_large", "The request is too large.");
    case "encoding.unsupported":
    case "charset.unsupported":
      return new ApiError(415, "unsupported", "This format is not supported.");
    default:
      return null;
  }
}

/**
 * What to write in the log. A failed query keeps its values in the message,
 * and those can be personal or secret, so only the query's text without
 * values and the database's own reason are logged.
 */
export function describeError(error: unknown): Record<string, unknown> {
  if (error instanceof DrizzleQueryError) {
    const cause: (Error & { code?: string; constraint?: string }) | undefined =
      error.cause;
    return {
      message: cause?.message ?? "The query failed.",
      code: cause?.code,
      constraint: cause?.constraint,
      query: error.query,
      stack: cause?.stack,
    };
  }
  if (!(error instanceof Error)) return { message: String(error) };
  return { message: error.message, stack: error.stack };
}

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error, _request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }
    const known = isApiError(error) ? error : fromBodyParser(error);
    if (!known) {
      logger.error(
        { route: response.locals.route, error: describeError(error) },
        "request failed",
      );
    }
    const answer =
      known ??
      new ApiError(500, "server_error", "Something went wrong. Try again.");
    response.status(answer.status).json({
      error: {
        code: answer.code,
        message: answer.message,
        fields: answer.fields,
        details: answer.details,
      },
    });
  };
}
