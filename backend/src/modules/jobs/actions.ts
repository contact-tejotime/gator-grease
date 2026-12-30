import { eq } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Transaction } from "../../db/client.ts";
import { jobs } from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import type { UploadedFile } from "../../http/upload.ts";
import { badRequest, conflict } from "../../lib/errors.ts";
import { officeMessage } from "../../messages/templates.ts";
import { loadCompany } from "../company/company.ts";
import { requireLocation } from "../customers/service.ts";
import { saveFile } from "../files/service.ts";
import { writeDiary, type Author } from "./diary.ts";
import { tellCustomer, type Delivery } from "./notify.ts";
import {
  customerOf,
  lockOpenJob,
  repeatSteps,
  requireJob,
  type Job,
  type JobStatus,
} from "./service.ts";

/** Moves a job to another status and writes it in the diary. */
export async function setStatus(
  context: Pick<AppContext, "now">,
  tx: Transaction,
  job: Job,
  status: JobStatus,
  author: Author,
  text: string,
  more: Partial<typeof jobs.$inferInsert> = {},
): Promise<void> {
  await tx
    .update(jobs)
    .set({ status, ...more })
    .where(eq(jobs.id, job.id));
  await writeDiary(context, tx, {
    companyId: job.companyId,
    jobId: job.id,
    kind: "status",
    author,
    text,
  });
}

/** "Skip quote and book": the job needs no answer from the customer. */
export function makeWorkOrder(
  context: AppContext,
  user: CurrentUser,
  id: string,
): Promise<void> {
  return context.db.transaction(async (tx) => {
    const job = await lockOpenJob(tx, user.companyId, id);
    if (job.status !== "draft" && job.status !== "quote") {
      throw conflict("This job is a work order already.");
    }
    await setStatus(
      context,
      tx,
      job,
      "work_order",
      user,
      "Made a work order without an accepted quote.",
    );
    for (const step of repeatSteps) await step(context, tx, job);
  });
}

/** Ends a job that will not be done. */
export function closeJob(
  context: AppContext,
  user: CurrentUser,
  id: string,
  status: "unsuccessful" | "cancelled",
  reason: string | null,
): Promise<void> {
  return context.db.transaction(async (tx) => {
    const job = await lockOpenJob(tx, user.companyId, id);
    const word = status === "cancelled" ? "Cancelled" : "Unsuccessful";
    await setStatus(
      context,
      tx,
      job,
      status,
      user,
      reason ? `${word}: ${reason}` : `${word}.`,
      { closedReason: reason, closedAt: context.now() },
    );
  });
}

/** A message in the office's own words. */
export function sendOfficeMessage(
  context: AppContext,
  user: CurrentUser,
  id: string,
  input: { channel: "email" | "text"; to: "billing" | "site"; text: string },
): Promise<{ sent: Delivery[] }> {
  return context.db.transaction(async (tx) => {
    const job = await requireJob(tx, user.companyId, id);
    const company = await loadCompany(tx, user.companyId);
    const customer = await customerOf(tx, job);
    const location = await requireLocation(tx, user.companyId, job.locationId);
    const contact =
      input.to === "billing"
        ? { email: customer.documentsEmail, mobile: customer.billingPhone }
        : { email: location.contactEmail, mobile: location.contactPhone };
    const address = input.channel === "email" ? contact.email : contact.mobile;
    if (!address) {
      throw badRequest("Check the marked fields.", {
        to:
          input.channel === "email"
            ? "There is no email for this person."
            : "There is no phone number for this person.",
      });
    }
    return {
      sent: await tellCustomer(context, tx, {
        company,
        jobId: id,
        author: user,
        what: `"${input.text}"`,
        content: officeMessage({
          company: company.name,
          number: job.number,
          place: location.name,
          text: input.text,
        }),
        emails: input.channel === "email" ? [address] : [],
        mobile: input.channel === "text" ? address : null,
      }),
    };
  });
}

/** Keeps a document with the job: a purchase order, a signed paper. */
export function addDocument(
  context: AppContext,
  user: CurrentUser,
  id: string,
  file: UploadedFile,
): Promise<{ fileId: string }> {
  return context.db.transaction(async (tx) => {
    await requireJob(tx, user.companyId, id);
    const saved = await saveFile(context, tx, {
      companyId: user.companyId,
      uploadedBy: user.id,
      ...file,
    });
    await writeDiary(context, tx, {
      companyId: user.companyId,
      jobId: id,
      kind: "file",
      author: user,
      text: `Added ${saved.originalName}.`,
      fileId: saved.id,
    });
    return { fileId: saved.id };
  });
}
