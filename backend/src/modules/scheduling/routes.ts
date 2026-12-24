import { z } from "zod";
import { bookingKind, handBackReason } from "../../db/schema/index.ts";
import { access, route } from "../../http/route.ts";
import {
  calendarDate,
  clockTime,
  gallons,
  hasChanges,
  idParams,
  optionalText,
  requiredText,
} from "../../http/validation.ts";
import { addDays } from "../../lib/dates.ts";
import { badRequest } from "../../lib/errors.ts";
import { loadCompany, todayOf } from "../company/company.ts";
import { requireJob } from "../jobs/service.ts";
import { linkParams, READ_LIMIT, WRITE_LIMIT } from "../quotes/routes.ts";
import {
  cancelBooking,
  createBooking,
  readBoard,
  suggestTimes,
  updateBooking,
} from "./bookings.ts";
import { decideHandBack, handBackJob, readHandBack } from "./handbacks.ts";
import { chooseOffer, offerTimes, readOffers } from "./offers.ts";
import {
  addClosedDay,
  createQueue,
  listClosedDays,
  listQueues,
  placeInQueue,
  removeClosedDay,
  updateQueue,
} from "./queues.ts";
import {
  readTechJob,
  readToday,
  readVisit,
  sayOnMyWay,
  startVisit,
} from "./tech.ts";
import { createTruck, readTrucks, updateTruck } from "./trucks.ts";

const office = access.roles("owner", "office");
const owner = access.roles("owner");
const technician = access.roles("technician");

const duration = z
  .int("Choose how long it takes.")
  .min(15, "Use at least 15 minutes.")
  .max(600, "Use at most 10 hours.");

const truckFields = z.strictObject({
  name: requiredText("Give the truck a name.", 60),
  tankGallons: z
    .array(
      z
        .int("Enter whole gallons.")
        .min(1, "Enter 1 or more.")
        .max(20_000, "This is too many gallons."),
    )
    .min(1, "Add at least one tank.")
    .max(4, "A truck has at most 4 tanks."),
  defaultDriverId: z.uuid("Choose a technician.").nullable(),
});

const bookingFields = z.strictObject({
  jobId: z.uuid("Choose the job to book.").nullable(),
  kind: z.enum(bookingKind.enumValues),
  technicianId: z.uuid("Choose a technician."),
  truckId: z.uuid("Choose a truck.").nullable(),
  date: calendarDate,
  time: clockTime,
  durationMinutes: duration.nullable(),
  estimatedGallons: gallons.nullable(),
  note: optionalText(500),
});

const timeFields = z.strictObject({
  technicianId: z.uuid("Choose a technician."),
  truckId: z.uuid("Choose a truck.").nullable().default(null),
  date: calendarDate,
  time: clockTime,
});

/** From one date to another, 1 to 42 days. Default: today. */
const rangeQuery = z.object({
  from: calendarDate.optional(),
  to: calendarDate.optional(),
});

export const schedulingRoutes = [
  /* ---------- Trucks ---------- */
  route({
    method: "get",
    path: "/trucks",
    access: office,
    handler: async ({ context, user }) => ({
      trucks: await readTrucks(context.db, user.companyId),
    }),
  }),
  route({
    method: "post",
    path: "/trucks",
    access: owner,
    body: truckFields.partial({ defaultDriverId: true }),
    status: 201,
    handler: ({ context, user, body }) =>
      createTruck(context, user, { defaultDriverId: null, ...body }),
  }),
  route({
    method: "patch",
    path: "/trucks/:id",
    access: owner,
    params: idParams,
    body: truckFields
      .extend({ archived: z.boolean() })
      .partial()
      .refine(hasChanges, "Nothing to change."),
    handler: ({ context, user, params, body }) =>
      updateTruck(context, user, params.id, body),
  }),

  /* ---------- The dispatch board ---------- */
  route({
    method: "get",
    path: "/dispatch",
    access: office,
    query: rangeQuery,
    handler: async ({ context, user, query }) => {
      const company = await loadCompany(context.db, user.companyId);
      const from = query.from ?? todayOf(context, company);
      const to = query.to ?? addDays(from, 1);
      if (to <= from || addDays(from, 42) < to) {
        throw badRequest("Choose a range of 1 to 42 days.");
      }
      return readBoard(context, user.companyId, from, to);
    },
  }),
  route({
    method: "get",
    path: "/dispatch/suggestions",
    access: office,
    query: z.object({ jobId: z.uuid() }),
    handler: async ({ context, user, query }) => {
      await requireJob(context.db, user.companyId, query.jobId);
      return suggestTimes(context, user.companyId, query.jobId);
    },
  }),
  route({
    method: "post",
    path: "/bookings",
    access: office,
    body: bookingFields.partial({
      jobId: true,
      kind: true,
      truckId: true,
      durationMinutes: true,
      estimatedGallons: true,
      note: true,
    }),
    status: 201,
    handler: ({ context, user, body }) =>
      createBooking(context, user, {
        jobId: null,
        kind: "visit",
        truckId: null,
        durationMinutes: null,
        estimatedGallons: null,
        note: null,
        ...body,
      }),
  }),
  route({
    method: "patch",
    path: "/bookings/:id",
    access: office,
    params: idParams,
    body: bookingFields
      .omit({ jobId: true, kind: true })
      .extend({ durationMinutes: duration })
      .partial()
      .refine(hasChanges, "Nothing to change."),
    handler: ({ context, user, params, body }) =>
      updateBooking(context, user, params.id, body),
  }),
  route({
    method: "post",
    path: "/bookings/:id/cancel",
    access: office,
    params: idParams,
    body: z
      .strictObject({ tellCustomer: z.boolean().default(true) })
      .default({ tellCustomer: true }),
    handler: ({ context, user, params, body }) =>
      cancelBooking(context, user, params.id, body),
  }),

  /* ---------- Jobs handed back ---------- */
  route({
    method: "get",
    path: "/hand-backs/:id",
    access: office,
    params: idParams,
    handler: ({ context, user, params }) =>
      readHandBack(context, user.companyId, params.id),
  }),
  route({
    method: "post",
    path: "/hand-backs/:id/reschedule",
    access: office,
    params: idParams,
    body: z.strictObject({ date: calendarDate, time: clockTime }),
    handler: ({ context, user, params, body }) =>
      decideHandBack(context, user, params.id, {
        outcome: "rescheduled",
        ...body,
      }),
  }),
  route({
    method: "post",
    path: "/hand-backs/:id/reassign",
    access: office,
    params: idParams,
    body: timeFields,
    handler: ({ context, user, params, body }) =>
      decideHandBack(context, user, params.id, {
        outcome: "reassigned",
        ...body,
      }),
  }),

  /* ---------- Times for the customer to choose ---------- */
  route({
    method: "post",
    path: "/jobs/:id/time-offers",
    access: office,
    params: idParams,
    body: z.strictObject({
      options: z
        .array(timeFields)
        .min(1, "Add at least one time.")
        .max(4, "Offer at most 4 times."),
    }),
    handler: ({ context, user, params, body }) =>
      offerTimes(context, user, params.id, body.options),
  }),
  route({
    method: "patch",
    path: "/jobs/:id/queue",
    access: office,
    params: idParams,
    body: z.strictObject({
      queueId: z.uuid("Choose a queue.").nullable(),
      holdUntil: calendarDate.nullable().default(null),
    }),
    handler: ({ context, user, params, body }) =>
      placeInQueue(context, user, params.id, body),
  }),

  /* ---------- Queues and closed days ---------- */
  route({
    method: "get",
    path: "/queues",
    access: office,
    handler: async ({ context, user }) => ({
      queues: await listQueues(context.db, user.companyId),
    }),
  }),
  route({
    method: "post",
    path: "/queues",
    access: owner,
    body: z.strictObject({ name: requiredText("Name the queue.", 60) }),
    status: 201,
    handler: ({ context, user, body }) => createQueue(context, user, body.name),
  }),
  route({
    method: "patch",
    path: "/queues/:id",
    access: owner,
    params: idParams,
    body: z
      .strictObject({
        name: requiredText("Name the queue.", 60),
        archived: z.boolean(),
      })
      .partial()
      .refine(hasChanges, "Nothing to change."),
    handler: ({ context, user, params, body }) =>
      updateQueue(context, user, params.id, body),
  }),
  route({
    method: "get",
    path: "/closed-days",
    access: office,
    handler: async ({ context, user }) => ({
      days: await listClosedDays(context, user.companyId),
    }),
  }),
  route({
    method: "post",
    path: "/closed-days",
    access: owner,
    body: z.strictObject({
      date: calendarDate,
      reason: requiredText("Say why: Christmas Day.", 80),
    }),
    status: 201,
    handler: ({ context, user, body }) => addClosedDay(context, user, body),
  }),
  route({
    method: "delete",
    path: "/closed-days/:id",
    access: owner,
    params: idParams,
    handler: ({ context, user, params }) =>
      removeClosedDay(context, user, params.id),
  }),

  /* ---------- The technician's phone ---------- */
  route({
    method: "get",
    path: "/tech/today",
    access: technician,
    handler: ({ context, user }) => readToday(context, user),
  }),
  route({
    method: "get",
    path: "/tech/jobs/:id",
    access: technician,
    params: idParams,
    handler: ({ context, user, params }) =>
      readTechJob(context, user, params.id),
  }),
  route({
    method: "post",
    path: "/tech/jobs/:id/on-my-way",
    access: technician,
    params: idParams,
    body: z.strictObject({ arrivesAt: clockTime }),
    handler: ({ context, user, params, body }) =>
      sayOnMyWay(context, user, params.id, body),
  }),
  route({
    method: "post",
    path: "/tech/jobs/:id/start",
    access: technician,
    params: idParams,
    handler: ({ context, user, params }) =>
      startVisit(context, user, params.id),
  }),
  route({
    method: "post",
    path: "/tech/jobs/:id/hand-back",
    access: technician,
    params: idParams,
    body: z.strictObject({
      reason: z.enum(handBackReason.enumValues, "Choose a reason."),
      note: optionalText(500).default(null),
    }),
    handler: ({ context, user, params, body }) =>
      handBackJob(context, user, params.id, body),
  }),

  /* ---------- Private links for customers ---------- */
  route({
    method: "get",
    path: "/public/visits/:token",
    access: access.link,
    limits: READ_LIMIT,
    params: linkParams,
    handler: ({ context, params }) => readVisit(context, params.token),
  }),
  route({
    method: "get",
    path: "/public/times/:token",
    access: access.link,
    limits: READ_LIMIT,
    params: linkParams,
    handler: ({ context, params }) => readOffers(context, params.token),
  }),
  route({
    method: "post",
    path: "/public/times/:token/choose",
    access: access.link,
    limits: WRITE_LIMIT,
    params: linkParams,
    body: z.strictObject({ offerId: z.uuid("Choose one of the times.") }),
    handler: ({ context, params, body }) =>
      chooseOffer(context, params.token, body.offerId),
  }),
];
