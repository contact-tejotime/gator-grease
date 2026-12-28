import type { Request, Response } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { mailcrmClientIp } from "../client-ip.ts";

const base = {
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req: Request, res: Response) =>
    void res
      .status(429)
      .json({ error: { code: "RATE_LIMITED", message: "Too many requests" } }),
} as const;
const countFailuresOnly = {
  skipSuccessfulRequests: true,
  requestWasSuccessful: (_q: Request, res: Response) =>
    res.statusCode < 400 || res.statusCode >= 500,
};
const ipKey = (req: Request) => {
  const ip = mailcrmClientIp(req);
  return ip ? ipKeyGenerator(ip) : "anon";
};
const adminKey = (req: Request) => req.admin?.id ?? ipKey(req);
const MIN = 60_000;
export const limiters = {
  mailcrmRead: rateLimit({
    ...base,
    ...countFailuresOnly,
    windowMs: MIN,
    limit: 600,
    keyGenerator: adminKey,
  }),
  mailcrmWrite: rateLimit({
    ...base,
    ...countFailuresOnly,
    windowMs: MIN,
    limit: 120,
    keyGenerator: adminKey,
  }),
  mailcrmPoll: rateLimit({
    ...base,
    ...countFailuresOnly,
    windowMs: MIN,
    limit: 240,
    keyGenerator: adminKey,
  }),
  mailcrmProbe: rateLimit({
    ...base,
    windowMs: 10 * MIN,
    limit: 30,
    keyGenerator: adminKey,
  }),
  mailcrmSend: rateLimit({
    ...base,
    windowMs: MIN,
    limit: 60,
    keyGenerator: adminKey,
  }),
  mailcrmUpload: rateLimit({
    ...base,
    windowMs: 60 * MIN,
    limit: 60,
    keyGenerator: adminKey,
  }),
  mailcrmPublic: rateLimit({
    ...base,
    windowMs: MIN,
    limit: 60,
    keyGenerator: ipKey,
  }),
  mailcrmTracking: rateLimit({
    ...base,
    windowMs: MIN,
    limit: 600,
    keyGenerator: ipKey,
  }),
  mailcrmBackup: rateLimit({
    ...base,
    windowMs: 10 * MIN,
    limit: 20,
    keyGenerator: adminKey,
  }),
  mailcrmRestorePreview: rateLimit({
    ...base,
    windowMs: 60 * MIN,
    limit: 30,
    keyGenerator: adminKey,
  }),
  mailcrmApiAuth: rateLimit({
    ...base,
    windowMs: 10 * MIN,
    limit: 30,
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_q: Request, res: Response) =>
      res.statusCode !== 401,
    keyGenerator: ipKey,
  }),
  mailcrmApiKey: rateLimit({
    ...base,
    windowMs: MIN,
    limit: 600,
    keyGenerator: (req: Request) => req.mailcrmApiKey?.id ?? ipKey(req),
  }),
};
