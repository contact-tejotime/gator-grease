import type { NextFunction, Request, RequestHandler, Response } from "express";

/** Lets a route be an async function. Express 5 would also catch it; this keeps the ported files as they were. */
export const asyncHandler =
  (
    handler: (
      req: Request,
      res: Response,
      next: NextFunction,
    ) => Promise<unknown>,
  ): RequestHandler =>
  (req, res, next) => {
    handler(req, res, next).catch(next);
  };
