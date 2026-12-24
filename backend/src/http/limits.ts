import type { Request, RequestHandler } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { ApiError } from "../lib/errors.ts";

/** How often one address, or one email, may call a route. */
export type Limit = {
  minutes: number;
  max: number;
  by: "address" | "email" | "address and email";
  /** Count only answers of 400 and above: a correct login costs nothing. */
  onlyFailures?: boolean;
};

function keyFor(by: Limit["by"]) {
  return (request: Request): string => {
    const address = ipKeyGenerator(request.ip ?? "unknown");
    const body = request.body as { email?: unknown } | undefined;
    const email =
      typeof body?.email === "string"
        ? body.email.trim().toLowerCase().slice(0, 320)
        : "";
    if (by === "address") return address;
    return by === "email" ? email : `${address} ${email}`;
  };
}

/** Counts live in memory: right for one API container. */
export function limitHandler(limit: Limit): RequestHandler {
  return rateLimit({
    windowMs: limit.minutes * 60_000,
    limit: limit.max,
    keyGenerator: keyFor(limit.by),
    skipSuccessfulRequests: limit.onlyFailures ?? false,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_request, _response, next) =>
      next(
        new ApiError(
          429,
          "too_many_tries",
          `Too many tries. Wait ${limit.minutes} minutes and try again.`,
        ),
      ),
  });
}
