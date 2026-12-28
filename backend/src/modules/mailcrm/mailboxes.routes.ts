import type { Request, Response } from "express";
import { asyncHandler } from "./platform/async-handler.ts";
import { validate } from "./platform/validate.ts";
import { limiters } from "./platform/rate-limit.ts";
import { mailcrmRouter } from "./mailcrm.routes.ts";
import * as mailboxes from "./mailboxes.service.ts";
import * as smtp from "./smtp.service.ts";
import {
  deleteQuery,
  diagnoseSchema,
  idParam,
  pauseSchema,
  sendTestSchema,
  updateMailboxSchema,
} from "./mailboxes.schemas.ts";

/**
 * Mailboxes and their connection (docs/mailcrm.md §Mailboxes): Quickly's /api/inboxes and
 * /api/smtp routers, under /mailcrm. There is no "add mailbox" and no credentials route:
 * every mailbox and its password come from env.
 */

// ---- Mailboxes ----

mailcrmRouter.get(
  "/mailboxes",
  limiters.mailcrmRead,
  asyncHandler(async (_req: Request, res: Response) => {
    res.json(await mailboxes.listMailboxes());
  }),
);

mailcrmRouter.get(
  "/mailboxes/:id",
  limiters.mailcrmRead,
  validate({ params: idParam }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await mailboxes.getMailbox(req.params.id));
  }),
);

mailcrmRouter.get(
  "/mailboxes/:id/usage",
  limiters.mailcrmRead,
  validate({ params: idParam }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await mailboxes.mailboxUsage(req.params.id));
  }),
);

mailcrmRouter.patch(
  "/mailboxes/:id",
  limiters.mailcrmWrite,
  validate({ params: idParam, body: updateMailboxSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await mailboxes.updateMailbox(req.params.id, req.body));
  }),
);

mailcrmRouter.delete(
  "/mailboxes/:id",
  limiters.mailcrmWrite,
  validate({ params: idParam, query: deleteQuery }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(
      await mailboxes.deleteMailbox(
        req.params.id,
        (req.query as { reassign?: boolean }).reassign === true,
      ),
    );
  }),
);

mailcrmRouter.post(
  "/mailboxes/:id/pause",
  limiters.mailcrmWrite,
  validate({ params: idParam, body: pauseSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await mailboxes.pauseMailbox(req.params.id, req.body.action));
  }),
);

mailcrmRouter.post(
  "/mailboxes/:id/unpause",
  limiters.mailcrmWrite,
  validate({ params: idParam }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await mailboxes.unpauseMailbox(req.params.id));
  }),
);

mailcrmRouter.post(
  "/mailboxes/:id/test",
  limiters.mailcrmProbe,
  validate({ params: idParam }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await smtp.testMailbox(req.params.id));
  }),
);

mailcrmRouter.post(
  "/mailboxes/:id/send-test",
  limiters.mailcrmProbe,
  validate({ params: idParam, body: sendTestSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await smtp.sendTestEmail(req.params.id, req.body.toEmail));
  }),
);

// ---- Connection settings (read-only) and Diagnose ----

mailcrmRouter.get(
  "/smtp/accounts",
  limiters.mailcrmRead,
  asyncHandler(async (_req: Request, res: Response) => {
    res.json(await smtp.listSmtpAccounts());
  }),
);

mailcrmRouter.get(
  "/smtp/mailboxes/:id",
  limiters.mailcrmRead,
  validate({ params: idParam }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await smtp.getSmtpAccount(req.params.id));
  }),
);

mailcrmRouter.post(
  "/smtp/mailboxes/:id/diagnose",
  limiters.mailcrmProbe,
  validate({ params: idParam, body: diagnoseSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await smtp.diagnoseMailbox(req.params.id, req.body?.toEmail));
  }),
);
