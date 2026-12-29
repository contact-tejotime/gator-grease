import { and, asc, desc, eq, ne, sql, type SQL } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor } from "../../db/client.ts";
import {
  authorities,
  customers,
  disposalReports,
  jobs,
  locations,
  manifests,
  signatures,
  traps,
  trucks,
  truckLoads,
  users,
} from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { isPlaceholder } from "../../lib/placeholders.ts";
import { dateLabel, localDate } from "../../lib/dates.ts";
import { ApiError, conflict, notFound } from "../../lib/errors.ts";
import { manifestCopy } from "../../messages/templates.ts";
import {
  manifestPdf,
  type PrintedManifest,
  type SignaturePictures,
} from "../../pdf/manifest.ts";
import { loadCompany, todayOf, type Company } from "../company/company.ts";
import { saveFile } from "../files/service.ts";
import { readStored } from "../files/stored.ts";
import { writeDiary } from "../jobs/diary.ts";
import { questionsOf } from "../reports/forms.ts";
import { answeredOf, reportOf } from "../reports/progress.ts";
import { SYSTEM_KEYS } from "../reports/questions.ts";
import { readFacility, ruleFor } from "./facility.ts";
import {
  daysLeftOf,
  dueOnOf,
  keepUntilOf,
  loadLabel,
  manifestLabel,
} from "./rules.ts";

/*
 * The state's grease waste service manifest of each job. Parts A and B come
 * from the company, the job and its service report; part C from the
 * disposal report of the load. Until it is sent, it is filled in from the
 * records each time, so fixing a missing zip fixes the manifest. Sending
 * keeps the printed values and the PDF.
 */

export type Manifest = typeof manifests.$inferSelect;

/** Where to fix a missing item. */
export type FixPlace =
  | "company"
  | "location"
  | "customer"
  | "facility"
  | "load"
  | "report"
  | "authorities";

export type MissingItem = {
  part: "A" | "B" | "C" | "send";
  text: string;
  fix: FixPlace;
};

export type Recipients = {
  restaurant: string[];
  county: { name: string; email: string | null };
  /**
   * A place saved without an email is not a city, Lehigh Acres for one: no
   * city copy then.
   */
  city: { name: string; email: string | null; saved: boolean };
};

async function requireManifest(
  executor: Executor,
  companyId: string,
  id: string,
  lock = false,
): Promise<Manifest> {
  const query = executor
    .select()
    .from(manifests)
    .where(and(eq(manifests.companyId, companyId), eq(manifests.id, id)));
  const [manifest] = lock ? await query.for("update") : await query;
  if (!manifest) throw notFound("This manifest does not exist.");
  return manifest;
}

/* ---------- Filling in parts A to C ---------- */

type Filled = {
  printed: PrintedManifest;
  missing: MissingItem[];
  recipients: Recipients;
  job: typeof jobs.$inferSelect;
  location: typeof locations.$inferSelect;
  customer: typeof customers.$inferSelect;
  disposedOn: string | null;
};

const text = (value: unknown) => (typeof value === "string" ? value : "");
const numberOf = (value: unknown) => (typeof value === "number" ? value : null);

async function fillIn(
  executor: Executor,
  company: Company,
  manifest: Manifest,
): Promise<Filled> {
  const [job] = await executor
    .select()
    .from(jobs)
    .where(eq(jobs.id, manifest.jobId));
  if (!job) throw new Error("The job of the manifest is missing.");
  const [location] = await executor
    .select()
    .from(locations)
    .where(eq(locations.id, job.locationId));
  const [customer] = await executor
    .select()
    .from(customers)
    .where(eq(customers.id, job.customerId));
  if (!location || !customer) throw new Error("The restaurant is missing.");
  const placeTraps = await executor
    .select()
    .from(traps)
    .where(eq(traps.locationId, location.id))
    .orderBy(asc(traps.number));

  const report = await reportOf(executor, job.id);
  const values = report
    ? (
        await answeredOf(
          executor,
          report,
          await questionsOf(executor, report.versionId),
        )
      ).values
    : new Map<string, unknown>();
  const signed = await executor
    .select({
      role: signatures.role,
      name: signatures.name,
      fileId: signatures.fileId,
    })
    .from(signatures)
    .where(eq(signatures.jobId, job.id));
  const fileOf = (role: string) =>
    signed.find((row) => row.role === role)?.fileId ?? null;
  const signerOf = (role: string) =>
    signed.find((row) => row.role === role)?.name ?? "";
  const [completer] = report?.completedBy
    ? await executor
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, report.completedBy))
    : [];
  // A form may leave the names out: then whoever signed or did the job counts.
  const haulerName =
    text(values.get(SYSTEM_KEYS.haulerName)) ||
    signerOf("hauler") ||
    (completer?.name ?? "");

  const [load] = manifest.loadId
    ? await executor
        .select()
        .from(truckLoads)
        .where(eq(truckLoads.id, manifest.loadId))
    : [];
  const [truck] = load
    ? await executor.select().from(trucks).where(eq(trucks.id, load.truckId))
    : [];
  const [disposal] = load
    ? await executor
        .select()
        .from(disposalReports)
        .where(eq(disposalReports.loadId, load.id))
    : [];
  const recorded = disposal?.recordedAt ? disposal : null;
  const facility = recorded ? await readFacility(executor, company.id) : null;
  const [takenBy] = recorded?.takenBy
    ? await executor
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, recorded.takenBy))
    : [];

  const trap1 = numberOf(values.get(SYSTEM_KEYS.trap1Gallons));
  const others = numberOf(values.get(SYSTEM_KEYS.otherTrapsGallons));
  const trapGallons = Array.from({ length: 8 }, () => "");
  if (trap1 !== null) trapGallons[0] = String(trap1);
  if (others !== null && others > 0) {
    trapGallons[1] =
      placeTraps.length > 2
        ? `${others} (traps 2 to ${placeTraps.length})`
        : String(others);
  }
  const kinds = new Set(placeTraps.map((trap) => trap.kind));
  const customerSigned = fileOf("customer");
  const signedOn = report?.lockedAt
    ? localDate(report.lockedAt, company.timeZone)
    : manifest.removedOn;
  const tanks = truck?.tankGallons ?? [];

  const printed: PrintedManifest = {
    number: manifestLabel(manifest.number),
    hauler: {
      company: company.name,
      address: company.address ?? "",
      city: company.city ?? "",
      state: company.state ?? "",
      zip: company.zip ?? "",
      county: company.county ?? "",
      phone: company.phone ?? "",
      licenseNumber: company.licenseNumber ?? "",
      contactName: company.contactName ?? "",
      contactEmail: company.contactEmail ?? company.email ?? "",
      driverName: text(values.get(SYSTEM_KEYS.driverName)) || haulerName,
      truckCapacityGallons: truck
        ? tanks.reduce((sum, gallons) => sum + gallons, 0)
        : null,
      tankGallons: [0, 1, 2, 3].map((index) => tanks[index] ?? null),
      removalDate: manifest.removedOn,
    },
    originator: {
      name: location.name,
      address: location.address,
      city: location.city,
      state: location.state,
      zip: location.zip ?? "",
      county: location.county,
      phone: location.contactPhone ?? "",
      contactName: location.contactName ?? "",
      contactEmail: location.contactEmail ?? customer.documentsEmail ?? "",
      duringBusinessHours: manifest.openForBusiness,
      removalDate: manifest.removedOn,
      receptacle: {
        interceptor: kinds.has("outside_interceptor"),
        trap: kinds.has("inside_trap"),
        outside: kinds.has("outside_interceptor"),
        inside: kinds.has("inside_trap"),
        other: false,
      },
      trapCondition:
        text(values.get(SYSTEM_KEYS.trapCondition)) || (report?.result ?? ""),
      trapGallons,
      haulerName,
      signedOn,
      operatorName: customerSigned
        ? text(values.get(SYSTEM_KEYS.customerName)) || signerOf("customer")
        : "",
    },
    disposal: recorded
      ? {
          facility: facility?.name ?? "",
          contactName: facility?.contactName ?? "",
          address: facility?.address ?? "",
          city: facility?.city ?? "",
          state: facility?.state ?? "",
          zip: facility?.zip ?? "",
          county: facility?.county ?? "",
          phone: facility?.phone ?? "",
          disposedOn: recorded.disposedOn ?? "",
          gallonsReceived: recorded.gallonsReceived ?? 0,
          certified: facility?.certified ?? false,
          ticketNumber: recorded.ticketNumber ?? "",
          haulerName: recorded.haulerName ?? takenBy?.name ?? "",
          operatorName: recorded.operatorName ?? "",
        }
      : null,
    signatures: {
      hauler: fileOf("hauler"),
      originator: customerSigned,
      disposalHauler: recorded?.haulerSignatureFileId ?? null,
      operator: recorded?.operatorSignatureFileId ?? null,
    },
  };

  const recipients = await recipientsOf(
    executor,
    company.id,
    location,
    customer,
  );
  return {
    printed,
    missing: missingOf(printed, recipients, Boolean(load)),
    recipients,
    job,
    location,
    customer,
    disposedOn: recorded?.disposedOn ?? null,
  };
}

/** The restaurant, its county and its city each get a copy. */
async function recipientsOf(
  executor: Executor,
  companyId: string,
  location: typeof locations.$inferSelect,
  customer: typeof customers.$inferSelect,
): Promise<Recipients> {
  const places = await executor
    .select()
    .from(authorities)
    .where(
      and(
        eq(authorities.companyId, companyId),
        eq(authorities.state, location.state),
        sql`lower(${authorities.name}) in (lower(${location.county}), lower(${location.city}))`,
      ),
    );
  const find = (kind: "county" | "city", name: string) =>
    places.find(
      (place) =>
        place.kind === kind && place.name.toLowerCase() === name.toLowerCase(),
    );
  const city = find("city", location.city);
  return {
    restaurant: [
      ...new Set(
        [customer.documentsEmail, location.documentsCopyEmail].filter(
          (email): email is string => Boolean(email),
        ),
      ),
    ],
    county: {
      name: location.county,
      email: find("county", location.county)?.manifestEmail ?? null,
    },
    city: {
      name: location.city,
      email: city?.manifestEmail ?? null,
      saved: city !== undefined,
    },
  };
}

/** What the state asks for that is still blank. */
export function missingOf(
  printed: PrintedManifest,
  recipients: Recipients,
  onLoad: boolean,
): MissingItem[] {
  const missing: MissingItem[] = [];
  const need = (
    part: MissingItem["part"],
    fix: FixPlace,
    items: [string, unknown][],
  ) => {
    for (const [name, value] of items) {
      if (value === "" || value === null || value === undefined) {
        missing.push({ part, text: name, fix });
      } else if (isPlaceholder(value)) {
        missing.push({ part, text: `${name}: still ${value}`, fix });
      }
    }
  };
  const { hauler, originator, disposal, signatures: signed } = printed;
  need("A", "company", [
    ["Company address", hauler.address],
    ["Company city", hauler.city],
    ["Company zip", hauler.zip],
    ["Company county", hauler.county],
    ["Company phone", hauler.phone],
    ["Hauler license number", hauler.licenseNumber],
    ["Company contact name", hauler.contactName],
    ["Company contact email", hauler.contactEmail],
  ]);
  need("A", "report", [["Driver name", hauler.driverName]]);
  if (!onLoad) {
    missing.push({
      part: "A",
      text: "Truck: the gallons are not on a truck load",
      fix: "load",
    });
  }
  need("B", "location", [
    ["Restaurant zip", originator.zip],
    ["Restaurant phone", originator.phone],
    ["Restaurant contact name", originator.contactName],
    ["Restaurant contact email", originator.contactEmail],
  ]);
  need("B", "report", [
    ["Hauler printed name", originator.haulerName],
    ["Hauler signature", signed.hauler],
  ]);
  if (originator.duringBusinessHours) {
    need("B", "report", [
      ["Restaurant signature: it was open", signed.originator],
    ]);
  }
  if (!disposal) {
    missing.push({
      part: "C",
      text: "Waiting for the disposal run, which fills in this part",
      fix: "load",
    });
  } else {
    need("C", "facility", [
      ["Facility name", disposal.facility],
      ["Facility address", disposal.address],
      ["Facility city", disposal.city],
      ["Facility zip", disposal.zip],
      ["Facility county", disposal.county],
      ["Facility phone", disposal.phone],
      ["Facility contact name", disposal.contactName],
    ]);
    need("C", "load", [
      ["Ticket number", disposal.ticketNumber],
      ["Facility operator's name", disposal.operatorName],
      ["Hauler signature at the facility", signed.disposalHauler],
      ["Facility operator's signature", signed.operator],
    ]);
  }
  if (recipients.restaurant.length === 0) {
    missing.push({
      part: "send",
      text: "Restaurant email for documents",
      fix: "customer",
    });
  }
  if (!recipients.county.email) {
    missing.push({
      part: "send",
      text: `Manifest email of ${recipients.county.name} County`,
      fix: "authorities",
    });
  }
  if (!recipients.city.saved) {
    missing.push({
      part: "send",
      text: `Manifest email of the city of ${recipients.city.name}, or saved without one when it is not a city`,
      fix: "authorities",
    });
  }
  return missing;
}

/* ---------- Reading ---------- */

const manifestRow = {
  id: manifests.id,
  number: manifests.number,
  status: manifests.status,
  removedOn: manifests.removedOn,
  dueOn: manifests.dueOn,
  jobId: manifests.jobId,
  jobNumber: jobs.number,
  place: locations.name,
  county: locations.county,
  city: locations.city,
  loadId: manifests.loadId,
  loadNumber: truckLoads.number,
  loadStatus: truckLoads.status,
  sentToRestaurantAt: manifests.sentToRestaurantAt,
  sentToCountyAt: manifests.sentToCountyAt,
  sentToCityAt: manifests.sentToCityAt,
};

export type ManifestView = "to_send" | "sent" | "all";

export async function listManifests(
  context: AppContext,
  user: CurrentUser,
  input: { view: ManifestView; loadId?: string },
) {
  const { db } = context;
  const company = await loadCompany(db, user.companyId);
  const today = todayOf(context, company);
  const filters: SQL[] = [eq(manifests.companyId, user.companyId)];
  if (input.view === "to_send") filters.push(ne(manifests.status, "sent"));
  if (input.view === "sent") filters.push(eq(manifests.status, "sent"));
  if (input.loadId) filters.push(eq(manifests.loadId, input.loadId));
  const rows = await db
    .select(manifestRow)
    .from(manifests)
    .innerJoin(jobs, eq(jobs.id, manifests.jobId))
    .innerJoin(locations, eq(locations.id, jobs.locationId))
    .leftJoin(truckLoads, eq(truckLoads.id, manifests.loadId))
    .where(and(...filters))
    .orderBy(
      input.view === "sent"
        ? sql`${manifests.sentToCountyAt} desc nulls last`
        : sql`${manifests.dueOn} asc nulls last`,
      desc(manifests.number),
    )
    .limit(200);
  return {
    today,
    manifests: rows.map((row) => describeRow(row, today)),
  };
}

function describeRow(
  row: {
    id: string;
    number: number;
    status: Manifest["status"];
    removedOn: string;
    dueOn: string | null;
    jobId: string;
    jobNumber: number;
    place: string;
    county: string;
    city: string;
    loadId: string | null;
    loadNumber: number | null;
    loadStatus: string | null;
    sentToRestaurantAt: Date | null;
    sentToCountyAt: Date | null;
    sentToCityAt: Date | null;
  },
  today: string,
) {
  const sentAt = [row.sentToRestaurantAt, row.sentToCountyAt, row.sentToCityAt]
    .filter((moment): moment is Date => moment !== null)
    .sort((a, b) => b.getTime() - a.getTime())[0];
  return {
    id: row.id,
    number: row.number,
    label: manifestLabel(row.number),
    status: row.status,
    removedOn: row.removedOn,
    dueOn: row.dueOn,
    daysLeft:
      row.dueOn && row.status !== "sent" ? daysLeftOf(row.dueOn, today) : null,
    job: { id: row.jobId, number: row.jobNumber },
    place: row.place,
    county: row.county,
    city: row.city,
    load:
      row.loadId && row.loadNumber !== null
        ? {
            id: row.loadId,
            label: loadLabel(row.loadNumber),
            status: row.loadStatus,
          }
        : null,
    sentAt: sentAt ?? null,
  };
}

export async function readManifest(
  context: AppContext,
  user: CurrentUser,
  id: string,
) {
  const { db } = context;
  const company = await loadCompany(db, user.companyId);
  const manifest = await requireManifest(db, user.companyId, id);
  const filled = await fillIn(db, company, manifest);
  const today = todayOf(context, company);
  const rule = await ruleFor(db, company.id, filled.location.state);
  const sent = manifest.status === "sent";
  const sentOn = manifest.sentToCountyAt
    ? localDate(manifest.sentToCountyAt, company.timeZone)
    : null;
  const [sender] = manifest.sentBy
    ? await db
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, manifest.sentBy))
    : [];
  const [row] = await db
    .select(manifestRow)
    .from(manifests)
    .innerJoin(jobs, eq(jobs.id, manifests.jobId))
    .innerJoin(locations, eq(locations.id, jobs.locationId))
    .leftJoin(truckLoads, eq(truckLoads.id, manifests.loadId))
    .where(eq(manifests.id, manifest.id));
  const report = await reportOf(db, manifest.jobId);
  return {
    manifest: {
      ...(row ? describeRow(row, today) : {}),
      openForBusiness: manifest.openForBusiness,
      sentToRestaurantAt: manifest.sentToRestaurantAt,
      sentToCountyAt: manifest.sentToCountyAt,
      sentToCityAt: manifest.sentToCityAt,
      sentHow: manifest.sentHow,
      sentBy: sender?.name ?? null,
      keepUntil: sentOn ? keepUntilOf(sentOn, rule) : null,
    },
    job: {
      id: filled.job.id,
      number: filled.job.number,
      place: filled.location.name,
      customerId: filled.customer.id,
      customer: filled.customer.name,
      locationId: filled.location.id,
    },
    printed: sent ? (manifest.printed as PrintedManifest) : filled.printed,
    missing: sent ? [] : filled.missing,
    recipients: filled.recipients,
    rule,
    report: report
      ? {
          status: report.status,
          totalGallons: report.totalGallons,
          result: report.result,
          sentAt: report.sentAt,
        }
      : null,
  };
}

/* ---------- The PDF ---------- */

async function picturesOf(
  context: Pick<AppContext, "db" | "storage">,
  printed: PrintedManifest,
): Promise<SignaturePictures> {
  const pictures: SignaturePictures = {};
  for (const [role, fileId] of Object.entries(printed.signatures) as [
    keyof PrintedManifest["signatures"],
    string | null,
  ][]) {
    if (!fileId) continue;
    const file = await readStored(context, fileId).catch(() => null);
    pictures[role] = file?.data ?? null;
  }
  return pictures;
}

/** The sent copy as it was sent; before that, a draft from the records. */
export async function readManifestPdf(
  context: AppContext,
  user: CurrentUser,
  id: string,
): Promise<{ name: string; data: Buffer }> {
  const { db } = context;
  const manifest = await requireManifest(db, user.companyId, id);
  const name = `Manifest ${manifestLabel(manifest.number)}.pdf`;
  if (manifest.pdfFileId) {
    const file = await readStored(context, manifest.pdfFileId);
    if (file) return { name, data: file.data };
  }
  const company = await loadCompany(db, user.companyId);
  const filled = await fillIn(db, company, manifest);
  const printed =
    manifest.status === "sent"
      ? (manifest.printed as PrintedManifest)
      : filled.printed;
  const data = await manifestPdf(printed, await picturesOf(context, printed), {
    draft:
      manifest.status === "sent"
        ? undefined
        : filled.printed.disposal
          ? "Draft: not sent yet."
          : "Draft: part C fills in when the load is emptied.",
  });
  return { name, data };
}

/* ---------- Sending ---------- */

type Group = "restaurant" | "county" | "city";
const SENT_COLUMN = {
  restaurant: "sentToRestaurantAt",
  county: "sentToCountyAt",
  city: "sentToCityAt",
} as const;

/**
 * Emails the manifest to the restaurant, the county and the city, or records
 * that the office delivered it by hand. With email switched off nothing is
 * sent and the manifest stays to send: the diary says "not sent".
 */
export async function sendManifest(
  context: AppContext,
  user: CurrentUser,
  id: string,
  input: { how: "email" | "hand" },
) {
  const deliveries = await context.db.transaction(async (tx) => {
    const company = await loadCompany(tx, user.companyId);
    const manifest = await requireManifest(tx, user.companyId, id, true);
    const label = manifestLabel(manifest.number);
    if (manifest.status === "sent") {
      throw conflict(`${label} was sent already.`, undefined, "already_sent");
    }
    if (manifest.status === "waiting_for_disposal") {
      throw conflict(
        `${label} waits for the disposal run: part C is still blank.`,
        undefined,
        "manifest_waiting",
      );
    }
    const filled = await fillIn(tx, company, manifest);
    const missing = filled.missing.filter(
      (item) => input.how === "email" || item.part !== "send",
    );
    if (missing.length > 0) {
      throw new ApiError(
        409,
        "manifest_incomplete",
        missing.length === 1
          ? `One item is missing: ${missing[0]?.text}.`
          : `${missing.length} items are missing. The first: ${missing[0]?.text}.`,
        { details: { missing } },
      );
    }
    const rule = await ruleFor(tx, company.id, filled.location.state);
    const pdf = await manifestPdf(
      filled.printed,
      await picturesOf(context, filled.printed),
    );
    const file = await saveFile(context, tx, {
      companyId: company.id,
      uploadedBy: user.id,
      data: pdf,
      type: "application/pdf",
      originalName: `Manifest ${label}.pdf`,
    });
    const now = context.now();
    const keep = {
      status: "sent" as const,
      printed: filled.printed,
      pdfFileId: file.id,
      sentBy: user.id,
    };

    if (input.how === "hand") {
      await tx
        .update(manifests)
        .set({
          ...keep,
          sentHow: "hand",
          sentToRestaurantAt: manifest.sentToRestaurantAt ?? now,
          sentToCountyAt: manifest.sentToCountyAt ?? now,
          sentToCityAt: manifest.sentToCityAt ?? now,
        })
        .where(eq(manifests.id, manifest.id));
      await writeDiary(context, tx, {
        companyId: company.id,
        jobId: manifest.jobId,
        kind: "file",
        author: user,
        text: `Manifest ${label} delivered to the restaurant, ${filled.recipients.county.name} County${filled.recipients.city.email ? ` and the city of ${filled.recipients.city.name}` : ""} by hand or by post.`,
        fileId: file.id,
      });
      return [];
    }

    const groups: [Group, string[]][] = [
      ["restaurant", filled.recipients.restaurant],
      ["county", [filled.recipients.county.email ?? ""]],
      [
        "city",
        filled.recipients.city.email ? [filled.recipients.city.email] : [],
      ],
    ];
    const results: {
      to: string;
      group: Group;
      status: "queued" | "not_configured";
    }[] = [];
    const sentNow: Partial<Record<(typeof SENT_COLUMN)[Group], Date>> = {};
    for (const [group, emails] of groups) {
      if (manifest[SENT_COLUMN[group]] || emails.length === 0) continue;
      let all = true;
      for (const to of emails) {
        const message = await context.messenger.send(tx, {
          companyId: company.id,
          company: company.name,
          channel: "email",
          to,
          content: manifestCopy({
            company: company.name,
            label,
            place: filled.location.name,
            address: `${filled.location.address}, ${filled.location.city}`,
            removedOn: dateLabel(manifest.removedOn),
            disposedOn: filled.disposedOn ? dateLabel(filled.disposedOn) : "",
            to: group,
            yearsKept: rule.yearsKept,
          }),
          attachments: [file.id],
        });
        results.push({ to, group, status: message.status });
        if (message.status !== "queued") all = false;
        await writeDiary(context, tx, {
          companyId: company.id,
          jobId: manifest.jobId,
          kind: "message",
          author: user,
          text: `Manifest ${label} sent by email to ${to}${group === "restaurant" ? "" : ` (${group === "county" ? `${filled.recipients.county.name} County` : `city of ${filled.recipients.city.name}`})`}.`,
          messageId: message.id,
        });
      }
      if (all) sentNow[SENT_COLUMN[group]] = now;
    }
    const done = (group: Group) =>
      Boolean(manifest[SENT_COLUMN[group]] ?? sentNow[SENT_COLUMN[group]]) ||
      (group === "city" && !filled.recipients.city.email);
    const everyone = done("restaurant") && done("county") && done("city");
    const changes = {
      ...sentNow,
      ...(everyone ? { ...keep, sentHow: "email" } : {}),
    };
    if (Object.keys(changes).length > 0) {
      await tx
        .update(manifests)
        .set(changes)
        .where(eq(manifests.id, manifest.id));
    }
    return results;
  });
  const view = await readManifest(context, user, id);
  return {
    ...view,
    deliveries,
    sent: view.manifest.status === "sent",
  };
}

/* ---------- Deadlines ---------- */

/** After an admin changes a rule, the manifests not sent yet follow it. */
export async function refreshDueDates(executor: Executor, companyId: string) {
  const rows = await executor
    .select({
      id: manifests.id,
      removedOn: manifests.removedOn,
      state: locations.state,
      disposedOn: disposalReports.disposedOn,
      recordedAt: disposalReports.recordedAt,
    })
    .from(manifests)
    .innerJoin(jobs, eq(jobs.id, manifests.jobId))
    .innerJoin(locations, eq(locations.id, jobs.locationId))
    .leftJoin(disposalReports, eq(disposalReports.loadId, manifests.loadId))
    .where(
      and(eq(manifests.companyId, companyId), ne(manifests.status, "sent")),
    );
  for (const row of rows) {
    const rule = await ruleFor(executor, companyId, row.state);
    await executor
      .update(manifests)
      .set({
        dueOn: dueOnOf(rule, {
          removedOn: row.removedOn,
          disposedOn: row.recordedAt ? row.disposedOn : null,
        }),
      })
      .where(eq(manifests.id, row.id));
  }
}

/** Parts A to C of a manifest as they would print now. */
export async function printedOf(
  executor: Executor,
  company: Company,
  manifest: Manifest,
): Promise<PrintedManifest> {
  return (await fillIn(executor, company, manifest)).printed;
}
