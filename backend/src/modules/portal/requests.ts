import { and, desc, eq, sql } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Transaction } from "../../db/client.ts";
import {
  customers,
  jobs,
  locations,
  serviceRequests,
  users,
} from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { badRequest, conflict, notFound } from "../../lib/errors.ts";
import { serviceRequested } from "../../messages/templates.ts";
import { loadCompany } from "../company/company.ts";
import { requireCustomer } from "../customers/service.ts";
import { writeDiary } from "../jobs/diary.ts";
import { insertJob, type Job } from "../jobs/service.ts";
import { isPlaceholder } from "../../lib/placeholders.ts";
import { ownCustomer, refuseReadOnly } from "./service.ts";

/* Module 8: a customer asks for a visit; the office makes a job of it. */

type ServiceRequest = typeof serviceRequests.$inferSelect;
type PreferredTime = NonNullable<ServiceRequest["preferredTime"]>;

const TIME_WORDS: Record<PreferredTime, string> = {
  mornings: "mornings",
  afternoons: "afternoons",
  any: "any time",
};

export type RequestInput = {
  locationId: string;
  note: string;
  preferredTime: PreferredTime | null;
  urgent: boolean;
};

/** The customer sends a request from the portal. The office is emailed. */
export async function createServiceRequest(
  context: AppContext,
  user: CurrentUser,
  input: RequestInput,
) {
  refuseReadOnly(user);
  const customerId = ownCustomer(user);
  const { companyId } = user;
  return context.db.transaction(async (tx) => {
    const [place] = await tx
      .select()
      .from(locations)
      .where(
        and(
          eq(locations.companyId, companyId),
          eq(locations.customerId, customerId),
          eq(locations.id, input.locationId),
        ),
      );
    if (!place || place.archivedAt) {
      throw badRequest("Check the marked fields.", {
        locationId: "Choose one of your locations.",
      });
    }
    const [request] = await tx
      .insert(serviceRequests)
      .values({
        companyId,
        customerId,
        locationId: place.id,
        note: input.note,
        preferredTime: input.preferredTime,
        urgent: input.urgent,
        requestedBy: user.id,
        createdAt: context.now(),
      })
      .returning();
    if (!request) throw new Error("The request was not saved.");
    const company = await loadCompany(tx, companyId);
    const customer = await requireCustomer(tx, companyId, customerId);
    // The company's own inbox. A sample placeholder is no address.
    if (company.email && !isPlaceholder(company.email)) {
      await context.messenger.send(tx, {
        companyId,
        company: company.name,
        channel: "email",
        to: company.email,
        content: serviceRequested({
          company: company.name,
          customer: customer.name,
          place: place.name,
          note: input.note,
          urgent: input.urgent,
          preferredTime: input.preferredTime
            ? TIME_WORDS[input.preferredTime]
            : null,
          url: `${context.config.adminUrl}/jobs#requests`,
        }),
      });
    }
    return {
      request: {
        id: request.id,
        status: request.status,
        location: place.name,
        createdAt: request.createdAt,
      },
    };
  });
}

/* ---------- The office ---------- */

export const REQUEST_VIEWS = ["new", "all"] as const;

export async function listServiceRequests(
  context: AppContext,
  companyId: string,
  view: (typeof REQUEST_VIEWS)[number],
) {
  const { db } = context;
  const [rows, counts] = await Promise.all([
    db
      .select({
        id: serviceRequests.id,
        createdAt: serviceRequests.createdAt,
        customerId: serviceRequests.customerId,
        customer: customers.name,
        locationId: serviceRequests.locationId,
        location: locations.name,
        address: locations.address,
        city: locations.city,
        note: serviceRequests.note,
        preferredTime: serviceRequests.preferredTime,
        urgent: serviceRequests.urgent,
        status: serviceRequests.status,
        jobId: serviceRequests.jobId,
        jobNumber: jobs.number,
        handledAt: serviceRequests.handledAt,
        closedReason: serviceRequests.closedReason,
        requestedBy: users.name,
      })
      .from(serviceRequests)
      .innerJoin(customers, eq(customers.id, serviceRequests.customerId))
      .innerJoin(locations, eq(locations.id, serviceRequests.locationId))
      .leftJoin(jobs, eq(jobs.id, serviceRequests.jobId))
      .leftJoin(users, eq(users.id, serviceRequests.requestedBy))
      .where(
        and(
          eq(serviceRequests.companyId, companyId),
          view === "new" ? eq(serviceRequests.status, "new") : undefined,
        ),
      )
      // Urgent ones first among the new.
      .orderBy(
        sql`${serviceRequests.status} = 'new' desc`,
        desc(serviceRequests.urgent),
        desc(serviceRequests.createdAt),
      )
      .limit(100),
    db
      .select({
        status: serviceRequests.status,
        count: sql<number>`count(*)::int`,
      })
      .from(serviceRequests)
      .where(eq(serviceRequests.companyId, companyId))
      .groupBy(serviceRequests.status),
  ]);
  const count = (status: ServiceRequest["status"]) =>
    counts.find((row) => row.status === status)?.count ?? 0;
  return {
    requests: rows,
    counts: {
      new: count("new"),
      all: counts.reduce((sum, row) => sum + row.count, 0),
    },
  };
}

async function lockNewRequest(
  tx: Transaction,
  companyId: string,
  id: string,
): Promise<ServiceRequest> {
  const [request] = await tx
    .select()
    .from(serviceRequests)
    .where(
      and(eq(serviceRequests.companyId, companyId), eq(serviceRequests.id, id)),
    )
    .for("update");
  if (!request) throw notFound("This request does not exist.");
  if (request.status !== "new") {
    throw conflict(
      request.status === "converted"
        ? "This request is a job already."
        : "This request is closed.",
      undefined,
      "request_handled",
    );
  }
  return request;
}

/** A draft job for the restaurant, with the customer's words in its diary. */
export async function convertServiceRequest(
  context: AppContext,
  user: CurrentUser,
  id: string,
): Promise<{ job: { id: string; number: number } }> {
  return context.db.transaction(async (tx) => {
    const request = await lockNewRequest(tx, user.companyId, id);
    const job: Job = await insertJob(context, tx, user.companyId, user.id, {
      locationId: request.locationId,
      ...(request.urgent && { category: "emergency" as const }),
      preferredTime: request.preferredTime,
      author: user,
      createdText: "Job created from the customer's service request.",
    });
    const [person] = request.requestedBy
      ? await tx
          .select({ name: users.name })
          .from(users)
          .where(eq(users.id, request.requestedBy))
      : [];
    await writeDiary(context, tx, {
      companyId: user.companyId,
      jobId: job.id,
      kind: "customer",
      author: { name: person?.name ?? "Customer" },
      text: [
        `Asked in the portal${request.urgent ? ", marked urgent" : ""}: ${request.note}`,
        request.preferredTime
          ? `Best time: ${TIME_WORDS[request.preferredTime]}.`
          : null,
      ]
        .filter(Boolean)
        .join(" "),
    });
    await tx
      .update(serviceRequests)
      .set({
        status: "converted",
        jobId: job.id,
        handledAt: context.now(),
        handledBy: user.id,
      })
      .where(eq(serviceRequests.id, request.id));
    return { job: { id: job.id, number: job.number } };
  });
}

export async function closeServiceRequest(
  context: AppContext,
  user: CurrentUser,
  id: string,
  reason: string,
): Promise<void> {
  await context.db.transaction(async (tx) => {
    const request = await lockNewRequest(tx, user.companyId, id);
    await tx
      .update(serviceRequests)
      .set({
        status: "closed",
        closedReason: reason,
        handledAt: context.now(),
        handledBy: user.id,
      })
      .where(eq(serviceRequests.id, request.id));
  });
}

/** How many requests wait for the office: for counts on other pages. */
export async function newRequestCount(
  context: AppContext,
  companyId: string,
): Promise<number> {
  const [row] = await context.db
    .select({ count: sql<number>`count(*)::int` })
    .from(serviceRequests)
    .where(
      and(
        eq(serviceRequests.companyId, companyId),
        eq(serviceRequests.status, "new"),
      ),
    );
  return row?.count ?? 0;
}
