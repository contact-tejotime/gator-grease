import { and, asc, eq, inArray } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import { timeOffers, users } from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { whenLabel, type DateString } from "../../lib/dates.ts";
import { badRequest, conflict } from "../../lib/errors.ts";
import { timesOffered } from "../../messages/templates.ts";
import { customerContact, loadCompany } from "../company/company.ts";
import { requireLocation } from "../customers/service.ts";
import { writeDiary } from "../jobs/diary.ts";
import { tellCustomer, type Delivery } from "../jobs/notify.ts";
import {
  customerOf,
  lockJob,
  lockOpenJob,
  requireJob,
} from "../jobs/service.ts";
import { createRecordLink, openRecordLink } from "../links/service.ts";
import {
  insertBooking,
  placeOf,
  tellCustomerOfVisit,
  tellTechnician,
} from "./bookings.ts";
import {
  openBookingOf,
  requireStaff,
  requireTruck,
  windowOf,
} from "./common.ts";

/* Times offered to a customer. They choose one from a private link. */

export type OfferInput = {
  technicianId: string;
  truckId: string | null;
  date: DateString;
  time: string;
};

export async function offerTimes(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
  options: OfferInput[],
): Promise<{ url: string; sent: Delivery[] }> {
  const { companyId } = user;
  return context.db.transaction(async (tx) => {
    const job = await lockOpenJob(tx, companyId, jobId);
    if (job.status !== "work_order") {
      throw conflict("Make this job a work order before you offer times.");
    }
    if (await openBookingOf(tx, jobId)) {
      throw conflict("This job is on the board already.");
    }
    const company = await loadCompany(tx, companyId);
    const customer = await customerOf(tx, job);
    const location = await requireLocation(tx, companyId, job.locationId);
    if (
      !location.contactEmail &&
      !location.contactPhone &&
      !customer.documentsEmail
    ) {
      throw badRequest(
        "There is no email or phone number for this customer. Add one first.",
      );
    }
    // Earlier offers are over: the new ones are the choice.
    await tx
      .update(timeOffers)
      .set({ status: "declined" })
      .where(
        and(eq(timeOffers.jobId, jobId), eq(timeOffers.status, "offered")),
      );
    for (const [index, option] of options.entries()) {
      await requireStaff(tx, companyId, option.technicianId).catch(() => {
        throw badRequest("Check the marked fields.", {
          [`options.${index}.technicianId`]: "Choose a technician.",
        });
      });
      if (option.truckId) await requireTruck(tx, companyId, option.truckId);
      const window = windowOf(
        company,
        option.date,
        option.time,
        job.durationMinutes,
      );
      await tx.insert(timeOffers).values({
        companyId,
        jobId,
        technicianId: option.technicianId,
        truckId: option.truckId,
        startsAt: window.startsAt,
        endsAt: window.endsAt,
        createdAt: context.now(),
      });
    }
    const url = await createRecordLink(context, tx, {
      companyId,
      purpose: "times",
      recordId: jobId,
    });
    await writeDiary(context, tx, {
      companyId,
      jobId,
      kind: "status",
      author: user,
      text: `Offered ${options.length} ${options.length === 1 ? "time" : "times"} to the customer.`,
    });
    const sent = await tellCustomer(context, tx, {
      company,
      jobId,
      author: user,
      what: "Times offered",
      content: timesOffered({
        company: company.name,
        name: location.contactName ?? customer.billingName ?? customer.name,
        place: location.name,
        count: options.length,
        url,
      }),
      emails: [location.contactEmail, customer.documentsEmail],
      mobile: location.contactPhone ?? customer.billingPhone,
    });
    return { url, sent };
  });
}

/** What the customer sees from the link. */
export async function readOffers(context: AppContext, token: string) {
  const { companyId, recordId } = await openRecordLink(context, "times", token);
  return readOffersOf(context, companyId, recordId);
}

/** The times offered for one job: from the link, or in the portal. */
export async function readOffersOf(
  context: AppContext,
  companyId: string,
  recordId: string,
) {
  const { db } = context;
  const [company, job] = await Promise.all([
    loadCompany(db, companyId),
    requireJob(db, companyId, recordId),
  ]);
  const location = await requireLocation(db, companyId, job.locationId);
  const offers = await db
    .select({
      id: timeOffers.id,
      startsAt: timeOffers.startsAt,
      endsAt: timeOffers.endsAt,
      status: timeOffers.status,
      technician: users.name,
    })
    .from(timeOffers)
    .innerJoin(users, eq(users.id, timeOffers.technicianId))
    .where(
      and(
        eq(timeOffers.jobId, recordId),
        inArray(timeOffers.status, ["offered", "chosen"]),
      ),
    )
    .orderBy(asc(timeOffers.startsAt));
  const chosen = offers.find((offer) => offer.status === "chosen") ?? null;
  const booking = await openBookingOf(db, recordId);
  return {
    company: customerContact(company),
    number: job.number,
    place: `${location.name}, ${location.address}, ${location.city}`,
    description: job.description,
    durationMinutes: job.durationMinutes,
    options: offers
      .filter((offer) => offer.status === "offered")
      .map(({ id, startsAt, endsAt, technician }) => ({
        id,
        startsAt,
        endsAt,
        technician,
        label: whenLabel(startsAt, company.timeZone),
      })),
    chosen: chosen
      ? { ...chosen, label: whenLabel(chosen.startsAt, company.timeZone) }
      : null,
    /** open: choose one. chosen: done. closed: booked another way or over. */
    state: chosen
      ? ("chosen" as const)
      : booking || job.status !== "work_order"
        ? ("closed" as const)
        : ("open" as const),
  };
}

/** The customer picks a time from the link: it is booked at once. */
export async function chooseOffer(
  context: AppContext,
  token: string,
  offerId: string,
): Promise<void> {
  const { companyId, recordId } = await openRecordLink(context, "times", token);
  await chooseOfferOf(context, companyId, recordId, offerId, null);
}

/**
 * Books the time a customer chose. The author is the portal login who chose
 * it; from the link it is the customer's billing name.
 */
export async function chooseOfferOf(
  context: AppContext,
  companyId: string,
  recordId: string,
  offerId: string,
  chosenBy: { name: string } | null,
): Promise<void> {
  await context.db.transaction(async (tx) => {
    const job = await lockJob(tx, companyId, recordId);
    const [offer] = await tx
      .select()
      .from(timeOffers)
      .where(and(eq(timeOffers.id, offerId), eq(timeOffers.jobId, recordId)));
    if (!offer) {
      throw badRequest("Check the marked fields.", {
        offerId: "Choose one of the times.",
      });
    }
    // A second tap is not an error.
    if (offer.status === "chosen") return;
    if (offer.status !== "offered" || job.status !== "work_order") {
      throw conflict(
        "These times are not open anymore. Call us, and we will help.",
        undefined,
        "offers_closed",
      );
    }
    if (await openBookingOf(tx, recordId)) {
      throw conflict(
        "This visit is booked already. Call us to change it.",
        undefined,
        "offers_closed",
      );
    }
    const company = await loadCompany(tx, companyId);
    const customer = await customerOf(tx, job);
    const person = await requireStaff(tx, companyId, offer.technicianId);
    const truck = offer.truckId
      ? await requireTruck(tx, companyId, offer.truckId)
      : null;
    const author = chosenBy ?? { name: customer.billingName ?? customer.name };
    const booking = await insertBooking(context, tx, {
      companyId,
      job,
      kind: "visit",
      placement: {
        company,
        person,
        truck,
        startsAt: offer.startsAt,
        endsAt: offer.endsAt,
      },
      estimatedGallons: job.estimatedGallons,
      note: null,
      createdBy: null,
      author,
    }).catch((error: unknown) => {
      throw error instanceof Error &&
        "code" in error &&
        error.code === "time_taken"
        ? conflict(
            "This time was taken a moment ago. Choose another one.",
            undefined,
            "time_taken",
          )
        : error;
    });
    await tx
      .update(timeOffers)
      .set({ status: "chosen", chosenAt: context.now() })
      .where(eq(timeOffers.id, offer.id));
    await tx
      .update(timeOffers)
      .set({ status: "declined" })
      .where(
        and(eq(timeOffers.jobId, recordId), eq(timeOffers.status, "offered")),
      );
    await writeDiary(context, tx, {
      companyId,
      jobId: job.id,
      kind: "customer",
      author,
      text: `Chose ${whenLabel(offer.startsAt, company.timeZone)} from the offered times${chosenBy ? " in the portal" : ""}.`,
    });
    await tellTechnician(context, tx, {
      company,
      person,
      change: "new",
      job,
      ...(await placeOf(tx, job)),
      startsAt: booking.startsAt,
    });
    await tellCustomerOfVisit(context, tx, {
      company,
      job,
      author: { name: "System" },
      startsAt: booking.startsAt,
      person,
      change: "new",
    });
  });
}
