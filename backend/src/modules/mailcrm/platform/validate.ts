import type { NextFunction, Request, Response } from "express";
import { z } from "zod/v3";
import { AppError } from "./errors.ts";

interface Schemas {
  body?: z.ZodTypeAny;
  query?: z.ZodTypeAny;
  params?: z.ZodTypeAny;
}
export function validate(schemas: Schemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (schemas.params)
        req.params = schemas.params.parse(req.params) as Request["params"];
      if (schemas.query) {
        // Express 5: req.query is a getter that parses the address again on every read.
        const value = {
          ...req.query,
          ...(schemas.query.parse(req.query) as object),
        };
        Object.defineProperty(req, "query", {
          value,
          writable: true,
          configurable: true,
          enumerable: true,
        });
      }
      // Express 5: a request without a body has no req.body at all.
      if (schemas.body) req.body = schemas.body.parse(req.body ?? {});
      next();
    } catch (err) {
      if (!(err instanceof z.ZodError)) return next(err);
      next(
        new AppError(
          400,
          "VALIDATION_ERROR",
          err.issues[0]?.message ?? "Validation failed",
          err.issues.map((i) => ({
            field: i.path.join(".") || "(root)",
            rule: i.code,
            message: i.message,
          })),
        ),
      );
    }
  };
}
