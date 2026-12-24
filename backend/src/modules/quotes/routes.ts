import { z } from "zod";
import { preferredTime } from "../../db/schema/index.ts";
import { sendDownload } from "../../http/download.ts";
import type { Limit } from "../../http/limits.ts";
import { access, route } from "../../http/route.ts";
import { requiredText } from "../../http/validation.ts";
import {
  acceptQuote,
  askQuestion,
  choosePreferredTime,
  readQuote,
  readQuotePdf,
} from "./service.ts";

/** The secret part of a private link. */
export const linkParams = z.object({ token: z.string().min(20).max(100) });

/** Enough for a person, too few to guess a token or to fill a mailbox. */
export const READ_LIMIT: Limit[] = [{ minutes: 5, max: 120, by: "address" }];
export const WRITE_LIMIT: Limit[] = [{ minutes: 15, max: 20, by: "address" }];

export const quoteRoutes = [
  route({
    method: "get",
    path: "/public/quotes/:token",
    access: access.link,
    limits: READ_LIMIT,
    params: linkParams,
    handler: ({ context, params }) => readQuote(context, params.token),
  }),
  route({
    method: "get",
    path: "/public/quotes/:token/pdf",
    access: access.link,
    limits: READ_LIMIT,
    params: linkParams,
    handler: async ({ context, params, response }) => {
      const pdf = await readQuotePdf(context, params.token);
      await sendDownload(response, { ...pdf, type: "application/pdf" });
    },
  }),
  route({
    method: "post",
    path: "/public/quotes/:token/accept",
    access: access.link,
    limits: WRITE_LIMIT,
    params: linkParams,
    body: z.strictObject({
      name: z
        .string()
        .trim()
        .min(3, "Type your full name.")
        .max(120, "Use at most 120 characters."),
    }),
    handler: ({ context, params, body }) =>
      acceptQuote(context, params.token, body.name),
  }),
  route({
    method: "post",
    path: "/public/quotes/:token/question",
    access: access.link,
    limits: WRITE_LIMIT,
    params: linkParams,
    body: z.strictObject({ text: requiredText("Type your question.", 1000) }),
    handler: ({ context, params, body }) =>
      askQuestion(context, params.token, body.text),
  }),
  route({
    method: "patch",
    path: "/public/quotes/:token/preferred-time",
    access: access.link,
    limits: WRITE_LIMIT,
    params: linkParams,
    body: z.strictObject({ preferredTime: z.enum(preferredTime.enumValues) }),
    handler: ({ context, params, body }) =>
      choosePreferredTime(context, params.token, body.preferredTime),
  }),
];
