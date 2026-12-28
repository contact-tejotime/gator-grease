import type { NextFunction, Request, Response } from "express";
import { z } from "zod/v3";
import { AppError } from "./errors.ts";
import { logger } from "./logger.ts";

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) return next(err);
  let e: AppError;
  if (err instanceof AppError) e = err;
  else if (err instanceof z.ZodError)
    e = new AppError(
      400,
      "VALIDATION_ERROR",
      "Validation failed",
      err.issues.map((i) => ({
        field: i.path.join(".") || "(root)",
        rule: i.code,
        message: i.message,
      })),
    );
  else {
    const status = (err as { status?: unknown }).status;
    if (typeof status === "number" && status >= 400 && status < 500)
      e = new AppError(
        status,
        status === 413 ? "PAYLOAD_TOO_LARGE" : "VALIDATION_ERROR",
        status === 413
          ? "The request is too large"
          : "The request could not be read",
      );
    else {
      logger.error({ err, route: res.locals.route }, "MailCRM request failed");
      e = new AppError(500, "INTERNAL_ERROR", "Internal error");
    }
  }
  res.status(e.httpStatus).json({
    error: {
      code: e.code,
      message: e.message,
      ...(e.details ? { details: e.details } : {}),
    },
  });
}
