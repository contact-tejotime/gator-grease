import { eq } from "drizzle-orm";
import { z } from "zod";
import type { AppContext } from "../../context.ts";
import { companies } from "../../db/schema/index.ts";
import { access, route } from "../../http/route.ts";
import type { UploadRule } from "../../http/upload.ts";
import {
  hasChanges,
  optionalEmail,
  optionalText,
  requiredText,
} from "../../http/validation.ts";
import { saveFile } from "../files/service.ts";
import { loadCompany } from "./company.ts";

/** The PDF maker cannot read WebP. */
const LOGO: UploadRule = {
  types: ["image/jpeg", "image/png"],
  maxMegabytes: 5,
};

const rate = z
  .int("Enter an amount.")
  .min(0, "Enter 0 or more.")
  .max(1_000_000);

const companyFields = z.strictObject({
  name: requiredText("Enter the name of the company.", 120),
  address: optionalText(),
  city: optionalText(),
  state: optionalText(2),
  zip: optionalText(10),
  county: optionalText(),
  phone: optionalText(40),
  email: optionalEmail,
  website: optionalText(),
  licenseNumber: optionalText(60),
  contactName: optionalText(),
  contactEmail: optionalEmail,
  taxRateBasisPoints: z
    .int("Enter a percentage.")
    .min(0, "Enter 0 or more.")
    .max(3000, "Enter at most 30%."),
  paymentInstructions: optionalText(2000),
  laborCentsPerHour: rate,
  fuelCentsPerJob: rate,
  disposalCentsPer100Gallons: rate,
  holdReportUntilPaid: z.boolean(),
  remindCustomers: z.boolean(),
  sendInvoiceOnCompletion: z.boolean(),
  chargeSavedCards: z.boolean(),
  textTechnicianOnBooking: z.boolean(),
  technicianSeesPrices: z.boolean(),
});

/** "test" takes only test cards. "refused": Stripe does not know our key. */
function onlineState(
  stripe: AppContext["stripe"],
): "off" | "refused" | "test" | "on" {
  if (!stripe) return "off";
  if (stripe.keyRefused()) return "refused";
  return stripe.live ? "on" : "test";
}

export const companyRoutes = [
  route({
    method: "get",
    path: "/company",
    access: access.roles("admin"),
    handler: async ({ context, user }) => ({
      ...(await loadCompany(context.db, user.companyId)),
      /** Shown in Settings, so nobody wonders why nothing arrives. */
      emailOn: context.config.smtp !== null,
      textsOn: context.config.twilio !== null,
      onlinePayments: onlineState(context.stripe),
    }),
  }),
  route({
    method: "patch",
    path: "/company",
    access: access.roles("admin"),
    body: companyFields.partial().refine(hasChanges, "Nothing to change."),
    handler: async ({ context, user, body }) => {
      await context.db
        .update(companies)
        .set(body)
        .where(eq(companies.id, user.companyId));
      return loadCompany(context.db, user.companyId);
    },
  }),
  route({
    method: "put",
    path: "/company/logo",
    access: access.roles("admin"),
    upload: LOGO,
    handler: async ({ context, user, file }) => {
      const saved = await saveFile(context, context.db, {
        companyId: user.companyId,
        uploadedBy: user.id,
        ...file,
      });
      await context.db
        .update(companies)
        .set({ logoFileId: saved.id })
        .where(eq(companies.id, user.companyId));
      return { logoFileId: saved.id };
    },
  }),
];
