import type { Request, Response } from "express";
import { z } from "zod/v3";
import { asyncHandler } from "./platform/async-handler.ts";
import { validate } from "./platform/validate.ts";
import { limiters } from "./platform/rate-limit.ts";
import { mailcrmRouter } from "./mailcrm.routes.ts";
import { systemHealth } from "./health.service.ts";

/** Quickly's GET /api/system-health under /mailcrm/health. POST /health/queue-mode lives with the queue-engine settings. */

const healthQuery = z
  .object({
    refresh: z
      .preprocess(
        (v) =>
          v === "true" || v === "1"
            ? true
            : v === "false" || v === "0"
              ? false
              : v,
        z.boolean(),
      )
      .default(false),
  })
  .strict();

mailcrmRouter.get(
  "/health",
  limiters.mailcrmPoll,
  validate({ query: healthQuery }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(
      await systemHealth(
        (req.query as unknown as { refresh: boolean }).refresh,
      ),
    );
  }),
);
