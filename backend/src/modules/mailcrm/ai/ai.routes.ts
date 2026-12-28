import type { Request, Response } from "express";
import { asyncHandler } from "../platform/async-handler.ts";
import { limiters } from "../platform/rate-limit.ts";
import { validate } from "../platform/validate.ts";
import { clearHealthCache } from "../health.service.ts";
import { mailcrmRouter } from "../mailcrm.routes.ts";
import {
  aiFeatureView,
  aiFeatureViews,
  saveAiFeature,
  verifyAiFeature,
} from "./classifier.ts";
import { featureParam, saveAiBody, verifyAiBody } from "./ai.schemas.ts";

/**
 * Settings → AI (Quickly's /api/settings/ai…). The provider, model and key come from the backend env
 * (owner, 2026-12-11), so Quickly's provider list and model list are gone: `/settings/ai/providers`
 * now reads as an unknown feature (404).
 */

mailcrmRouter.get(
  "/settings/ai",
  limiters.mailcrmRead,
  asyncHandler(async (_req: Request, res: Response) => {
    res.json({ features: await aiFeatureViews() });
  }),
);

mailcrmRouter.get(
  "/settings/ai/:featureId",
  limiters.mailcrmRead,
  validate({ params: featureParam }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await aiFeatureView(String(req.params.featureId)));
  }),
);

mailcrmRouter.post(
  "/settings/ai/:featureId",
  limiters.mailcrmWrite,
  validate({ params: featureParam, body: saveAiBody }),
  asyncHandler(async (req: Request, res: Response) => {
    const out = await saveAiFeature(String(req.params.featureId), req.body);
    clearHealthCache();
    res.json(out);
  }),
);

/** Sends one short prompt to the provider, so it counts as a probe. */
mailcrmRouter.post(
  "/settings/ai/:featureId/verify",
  limiters.mailcrmProbe,
  validate({ params: featureParam, body: verifyAiBody }),
  asyncHandler(async (req: Request, res: Response) => {
    const out = await verifyAiFeature(String(req.params.featureId));
    clearHealthCache();
    res.json(out);
  }),
);
