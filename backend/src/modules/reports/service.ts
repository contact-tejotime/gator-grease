import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor, Transaction } from "../../db/client.ts";
import {
  bookings,
  damageNotePhotos,
  damageNotes,
  files,
  forms,
  formVersions,
  jobs,
  locations,
  photos,
  reportAnswers,
  serviceReports,
  signatures,
  traps,
  users,
} from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import type { UploadedFile } from "../../http/upload.ts";
import { addDays, addMinutes } from "../../lib/dates.ts";
import { ApiError, badRequest, conflict, notFound } from "../../lib/errors.ts";
import { zipOf } from "../../lib/zip.ts";
import { loadCompany, todayOf, type Company } from "../company/company.ts";
import { addFileRule, saveFile } from "../files/service.ts";
import { readStored } from "../files/stored.ts";
import { setStatus } from "../jobs/actions.ts";
import { SYSTEM, writeDiary, type Author } from "../jobs/diary.ts";
import { lockOpenJob, requireJob, type Job } from "../jobs/service.ts";
import { billingOfJob, type InvoiceSummary } from "../invoices/summary.ts";
import { requireTrap } from "../customers/service.ts";
import { requireTemplate } from "../pricing/service.ts";
import { bookingsBetween, describeBookings } from "../scheduling/bookings.ts";
import { LIVE_STATUSES, type Booking } from "../scheduling/common.ts";
import { reportPdf } from "../../pdf/report.ts";
import {
  createForm,
  currentVersionOf,
  formForTemplate,
  questionsOf,
} from "./forms.ts";
import { answeredOf, reportOf, type Report } from "./progress.ts";
import {
  checkAnswer,
  cleanAnswer,
  gallonsOf,
  isAnswered,
  isSkipped,
  missingAnswers,
  progressOf,
  ROLE_OF_KEY,
  STAGE_OF_KEY,
  STARTER_FORM,
  SYSTEM_KEYS,
  totalOf,
  type AnswerValue,
  type Question,
} from "./questions.ts";

/*
 * The service report on the technician's phone, and what the office sees of
 * it. Answers, photos and signatures change only while the technician is on
 * site; completing the job locks them.
 */

export type PhotoStage = (typeof photos.$inferSelect)["stage"];
export type SignatureRole = "hauler" | "customer";

export const STAGE_WORDS: Record<PhotoStage, string> = {
  before: "Before cleaning",
  after: "After cleaning",
  work_area: "Completed work area",
  other: "Other",
};

/* ---------- Who may open the files of a report ---------- */

/** A technician sees the photos and signatures of their own jobs. */
addFileRule(async ({ db }, user, file) => {
  if (!user.roles.includes("technician")) return false;
  const own = (jobIds: string[]) =>
    jobIds.length === 0
      ? Promise.resolve([])
      : db
          .select({ id: bookings.id })
          .from(bookings)
          .where(
            and(
              inArray(bookings.jobId, jobIds),
              eq(bookings.technicianId, user.id),
              ne(bookings.status, "cancelled"),
            ),
          )
          .limit(1);
  const photoJobs = await db
    .select({ jobId: photos.jobId })
    .from(photos)
    .where(eq(photos.fileId, file.id));
  const signedJobs = await db
    .select({ jobId: signatures.jobId })
    .from(signatures)
    .where(eq(signatures.fileId, file.id));
  const jobIds = [...photoJobs, ...signedJobs].map((row) => row.jobId);
  if ((await own(jobIds)).length > 0) return true;
  // The photo of a trap at a restaurant the technician is booked for.
  const places = await db
    .select({ locationId: traps.locationId })
    .from(traps)
    .where(eq(traps.photoFileId, file.id));
  if (places.length === 0) return false;
  const visits = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      inArray(
        jobs.locationId,
        places.map((place) => place.locationId),
      ),
    );
  return (await own(visits.map((visit) => visit.id))).length > 0;
});

/* ---------- The report of a job ---------- */

/**
 * Starts the report of a job with the form of its template. A company that
 * has no form yet gets the starter form first.
 */
export async function ensureReport(
  context: Pick<AppContext, "now">,
  tx: Transaction,
  job: Job,
  startedBy: string | null,
): Promise<Report> {
  const existing = await reportOf(tx, job.id);
  if (existing) return existing;
  const template = await requireTemplate(tx, job.companyId, job.templateId);
  const form =
    (await formForTemplate(tx, job.companyId, template)) ??
    (await createForm(context, tx, job.companyId, null, STARTER_FORM));
  const version = await currentVersionOf(tx, form.id);
  const [report] = await tx
    .insert(serviceReports)
    .values({
      companyId: job.companyId,
      jobId: job.id,
      versionId: version.id,
      startedBy,
      createdAt: context.now(),
    })
    .onConflictDoNothing({ target: serviceReports.jobId })
    .returning();
  // Two calls at once: the other one made it.
  return report ?? (await reportOf(tx, job.id))!;
}

/** The technician's own visit for a job. "write" needs them on site. */
async function ownVisit(
  executor: Executor,
  user: CurrentUser,
  jobId: string,
  mode: "read" | "write",
): Promise<Booking> {
  const query = executor
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.companyId, user.companyId),
        eq(bookings.jobId, jobId),
        eq(bookings.technicianId, user.id),
        ne(bookings.status, "cancelled"),
      ),
    )
    .orderBy(desc(bookings.createdAt))
    .limit(1);
  const [booking] = mode === "write" ? await query.for("update") : await query;
  if (!booking) throw notFound("This job is not on your list.");
  if (booking.status === "done" && mode === "write") {
    throw conflict(
      "This job is completed. The report is locked.",
      undefined,
      "report_locked",
    );
  }
  if (booking.status !== "on_site" && booking.status !== "done") {
    throw conflict(
      "Start the job first: the report opens on site.",
      undefined,
      "not_started",
    );
  }
  return booking;
}

/** The report the technician may still change. */
async function openReportOf(
  context: Pick<AppContext, "now">,
  tx: Transaction,
  user: CurrentUser,
  jobId: string,
): Promise<{ job: Job; report: Report }> {
  await ownVisit(tx, user, jobId, "write");
  const job = await lockOpenJob(tx, user.companyId, jobId);
  const report = await ensureReport(context, tx, job, user.id);
  if (report.status !== "in_progress") {
    throw conflict(
      "This report is signed and locked.",
      undefined,
      "report_locked",
    );
  }
  return { job, report };
}

const personName = async (executor: Executor, id: string | null) => {
  if (!id) return null;
  const [person] = await executor
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, id));
  return person?.name ?? null;
};

/** Everything of a report, as the phone and the office show it. */
export async function describeReport(
  executor: Executor,
  job: Job,
  report: Report,
) {
  const [version] = await executor
    .select({
      number: formVersions.number,
      name: forms.name,
      badge: forms.badge,
    })
    .from(formVersions)
    .innerJoin(forms, eq(forms.id, formVersions.formId))
    .where(eq(formVersions.id, report.versionId));
  const questions = await questionsOf(executor, report.versionId);
  const answered = await answeredOf(executor, report, questions);
  const answerRows = await executor
    .select()
    .from(reportAnswers)
    .where(eq(reportAnswers.reportId, report.id));
  const photoRows = await executor
    .select({
      id: photos.id,
      questionId: photos.questionId,
      stage: photos.stage,
      fileId: photos.fileId,
      caption: photos.caption,
      takenAt: photos.takenAt,
      takenBy: users.name,
      source: photos.source,
      latitude: photos.latitude,
      longitude: photos.longitude,
      position: photos.position,
    })
    .from(photos)
    .leftJoin(users, eq(users.id, photos.takenBy))
    .where(eq(photos.jobId, job.id))
    .orderBy(asc(photos.stage), asc(photos.position), asc(photos.takenAt));
  const notes = await executor
    .select()
    .from(damageNotes)
    .where(eq(damageNotes.jobId, job.id));
  const links =
    notes.length > 0
      ? await executor
          .select()
          .from(damageNotePhotos)
          .where(
            inArray(
              damageNotePhotos.noteId,
              notes.map((note) => note.id),
            ),
          )
      : [];
  const signed = await executor
    .select({
      role: signatures.role,
      name: signatures.name,
      fileId: signatures.fileId,
      signedAt: signatures.signedAt,
      signedBy: users.name,
    })
    .from(signatures)
    .leftJoin(users, eq(users.id, signatures.signedBy))
    .where(eq(signatures.jobId, job.id));

  const damageOf = (stage: "before" | "after") => {
    const note = notes.find((item) => item.stage === stage);
    if (!note) return null;
    return {
      damageSeen: note.damageSeen,
      description: note.description,
      photoIds: links
        .filter((link) => link.noteId === note.id)
        .map((link) => link.photoId),
      recordedAt: note.recordedAt,
    };
  };
  const damage = { before: damageOf("before"), after: damageOf("after") };
  const signatureOf = (role: SignatureRole) => {
    const row = signed.find((item) => item.role === role);
    return row
      ? {
          name: row.name,
          fileId: row.fileId,
          signedAt: row.signedAt,
          signedBy: row.signedBy,
        }
      : null;
  };

  const views = questions.map((question) => {
    const row = answerRows.find((item) => item.questionId === question.id);
    const skipped = isSkipped(question, answered.values);
    const sourcesAnswered =
      question.type === "number_total" &&
      question.choices.some((key) => answered.values.has(key));
    return {
      id: question.id,
      key: question.key,
      position: question.position,
      text: question.text,
      type: question.type,
      required: question.required,
      help: question.help,
      choices: question.choices,
      // The phone works out skipped questions itself while the signal is weak.
      skipIfKey: question.skipIfKey,
      skipIfValue: question.skipIfValue,
      stage:
        question.type === "photo"
          ? (STAGE_OF_KEY[question.key] ?? "other")
          : null,
      role:
        question.type === "signature"
          ? (ROLE_OF_KEY[question.key] ?? null)
          : null,
      skipped,
      answered: isAnswered(question, answered),
      answer:
        question.type === "number_total"
          ? sourcesAnswered
            ? totalOf(question, answered.values)
            : null
          : (answered.values.get(question.key) ?? null),
      answeredAt: row?.answeredAt ?? null,
    };
  });

  const missing = [
    ...missingAnswers(questions, answered).map((question) => ({
      key: question.key,
      position: question.position,
      text: question.text,
    })),
    ...(["before", "after"] as const).flatMap((stage) => {
      const question = questions.find(
        (item) =>
          item.type === "photo" &&
          STAGE_OF_KEY[item.key] === stage &&
          !isSkipped(item, answered.values),
      );
      return question && !damage[stage]
        ? [
            {
              key: `damage_${stage}`,
              position: question.position,
              text:
                stage === "before"
                  ? "Damage already there?"
                  : "Any damage after cleaning?",
            },
          ]
        : [];
    }),
  ].sort((a, b) => a.position - b.position);

  return {
    report: {
      id: report.id,
      status: report.status,
      version: version?.number ?? 1,
      form: version?.name ?? "Service report",
      badge: version?.badge ?? "Service report",
      lockedAt: report.lockedAt,
      sentAt: report.sentAt,
      openForBusiness: report.openForBusiness,
      totalGallons: report.totalGallons,
      grayWaterGallons: report.grayWaterGallons,
      fogGallons: report.fogGallons,
      result: report.result,
      pdfFileId: report.pdfFileId,
      startedBy: await personName(executor, report.startedBy),
      completedBy: await personName(executor, report.completedBy),
      startedAt: report.createdAt,
    },
    questions: views,
    photos: photoRows,
    damage,
    signatures: {
      hauler: signatureOf("hauler"),
      customer: signatureOf("customer"),
    },
    progress: progressOf(questions, answered),
    missing,
    gallons: gallonsOf(questions, answered.values),
  };
}
export type ReportView = Awaited<ReturnType<typeof describeReport>>;

/** The report on the technician's phone. */
export async function readTechReport(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
) {
  const booking = await ownVisit(context.db, user, jobId, "read");
  const company = await loadCompany(context.db, user.companyId);
  let job = await requireJob(context.db, user.companyId, jobId);
  let report = await reportOf(context.db, jobId);
  if (!report) {
    if (booking.status !== "on_site") {
      throw notFound("This job has no service report.");
    }
    // A job started before reports existed gets its report now.
    report = await context.db.transaction(async (tx) => {
      job = await lockOpenJob(tx, user.companyId, jobId);
      return ensureReport(context, tx, job, user.id);
    });
  }
  const location = await requireLocationOf(context.db, job);
  const placeTraps = await context.db
    .select()
    .from(traps)
    .where(eq(traps.locationId, job.locationId))
    .orderBy(asc(traps.number));
  return {
    job: {
      id: job.id,
      number: job.number,
      status: job.status,
      description: job.description,
    },
    location: { id: location.id, name: location.name },
    booking: { id: booking.id, status: booking.status },
    technician: { id: user.id, name: user.name },
    traps: placeTraps
      .filter((trap) => !trap.archivedAt)
      .map((trap) => ({
        id: trap.id,
        number: trap.number,
        kind: trap.kind,
        capacityGallons: trap.capacityGallons,
        capacityEstimated: trap.capacityEstimated,
      })),
    timeZone: company.timeZone,
    ...(await describeReport(context.db, job, report)),
  };
}

async function requireLocationOf(executor: Executor, job: Job) {
  const [location] = await executor
    .select()
    .from(locations)
    .where(eq(locations.id, job.locationId));
  if (!location) throw new Error("The location of the job is missing.");
  return location;
}

/* ---------- Answers ---------- */

export async function saveAnswer(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
  questionId: string,
  value: AnswerValue | null,
) {
  return context.db.transaction(async (tx) => {
    const { job, report } = await openReportOf(context, tx, user, jobId);
    const questions = await questionsOf(tx, report.versionId);
    const question = questions.find((item) => item.id === questionId);
    if (!question) throw notFound("This question is not in the report.");
    const empty =
      value === null ||
      (typeof value === "string" && value.trim() === "") ||
      (Array.isArray(value) && value.length === 0);
    if (empty) {
      // An emptied box, or no option ticked: the question has no answer.
      await tx
        .delete(reportAnswers)
        .where(
          and(
            eq(reportAnswers.reportId, report.id),
            eq(reportAnswers.questionId, question.id),
          ),
        );
    } else {
      const problem = checkAnswer(question, value);
      if (problem) throw badRequest(problem, { value: problem });
      const cleaned = cleanAnswer(question, value);
      await tx
        .insert(reportAnswers)
        .values({
          companyId: user.companyId,
          reportId: report.id,
          questionId: question.id,
          value: cleaned,
          answeredBy: user.id,
          answeredAt: context.now(),
        })
        .onConflictDoUpdate({
          target: [reportAnswers.reportId, reportAnswers.questionId],
          set: {
            value: cleaned,
            answeredBy: user.id,
            answeredAt: context.now(),
          },
        });
    }
    const view = await describeReport(tx, job, report);
    return {
      question: view.questions.find((item) => item.id === question.id),
      // Answers can hide or show later questions, and change the total.
      questions: view.questions.map(({ id, skipped, answered, answer }) => ({
        id,
        skipped,
        answered,
        answer,
      })),
      progress: view.progress,
      gallons: view.gallons,
    };
  });
}

/* ---------- Photos ---------- */

export type PhotoInput = {
  questionId?: string;
  stage?: PhotoStage;
  caption?: string | null;
  takenAt?: string;
  latitude?: number;
  longitude?: number;
};

/** The phone may send a photo later than it was taken, but not from the future. */
function takenAtOf(context: Pick<AppContext, "now">, sent?: string): Date {
  const now = context.now();
  if (!sent) return now;
  const at = new Date(sent);
  const earliest = addMinutes(now, -24 * 60);
  if (Number.isNaN(at.getTime()) || at < earliest || at > addMinutes(now, 5)) {
    return now;
  }
  return at;
}

async function nextPosition(
  executor: Executor,
  jobId: string,
  stage: PhotoStage,
): Promise<number> {
  const [last] = await executor
    .select({ position: photos.position })
    .from(photos)
    .where(and(eq(photos.jobId, jobId), eq(photos.stage, stage)))
    .orderBy(desc(photos.position))
    .limit(1);
  return (last?.position ?? 0) + 1;
}

const photoText = (stage: PhotoStage, caption: string | null | undefined) =>
  `Photo added: ${STAGE_WORDS[stage].toLowerCase()}${caption ? `, "${caption}"` : ""}.`;

export async function addTechPhoto(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
  input: PhotoInput,
  file: UploadedFile,
) {
  return context.db.transaction(async (tx) => {
    const { report } = await openReportOf(context, tx, user, jobId);
    let stage = input.stage ?? null;
    let questionId: string | null = null;
    if (input.questionId) {
      const question = (await questionsOf(tx, report.versionId)).find(
        (item) => item.id === input.questionId,
      );
      if (!question || question.type !== "photo") {
        throw badRequest("Check the marked fields.", {
          questionId: "This is not a photo question of the report.",
        });
      }
      questionId = question.id;
      stage = STAGE_OF_KEY[question.key] ?? "other";
    }
    if (!stage) {
      throw badRequest("Check the marked fields.", {
        stage: "Say which part of the report the photo belongs to.",
      });
    }
    const saved = await saveFile(context, tx, {
      companyId: user.companyId,
      uploadedBy: user.id,
      ...file,
    });
    const [photo] = await tx
      .insert(photos)
      .values({
        companyId: user.companyId,
        jobId,
        questionId,
        stage,
        fileId: saved.id,
        caption: input.caption ?? null,
        takenAt: takenAtOf(context, input.takenAt),
        takenBy: user.id,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        source: "technician",
        position: await nextPosition(tx, jobId, stage),
        createdAt: context.now(),
      })
      .returning();
    if (!photo) throw new Error("The photo was not saved.");
    await writeDiary(context, tx, {
      companyId: user.companyId,
      jobId,
      kind: "file",
      author: user,
      text: photoText(stage, input.caption),
    });
    return { photo: { ...photo, takenBy: user.name } };
  });
}

/** The photo of a job of the technician, while the report is open. */
async function ownPhoto(
  context: Pick<AppContext, "now">,
  tx: Transaction,
  user: CurrentUser,
  photoId: string,
) {
  const [photo] = await tx
    .select()
    .from(photos)
    .where(and(eq(photos.companyId, user.companyId), eq(photos.id, photoId)));
  if (!photo) throw notFound("This photo does not exist.");
  await openReportOf(context, tx, user, photo.jobId);
  if (photo.source !== "technician") {
    throw conflict("The office added this photo. Ask the office to change it.");
  }
  return photo;
}

export function updatePhoto(
  context: AppContext,
  user: CurrentUser,
  photoId: string,
  changes: { caption: string | null },
) {
  return context.db.transaction(async (tx) => {
    const photo = await ownPhoto(context, tx, user, photoId);
    const [updated] = await tx
      .update(photos)
      .set({ caption: changes.caption })
      .where(eq(photos.id, photo.id))
      .returning();
    return { photo: updated };
  });
}

/** Retake and delete: gone from the report and from storage. */
export async function removePhoto(
  context: AppContext,
  user: CurrentUser,
  photoId: string,
): Promise<void> {
  const path = await context.db.transaction(async (tx) => {
    const photo = await ownPhoto(context, tx, user, photoId);
    await tx.delete(photos).where(eq(photos.id, photo.id));
    // A file that another record still shows stays.
    const [other] = await tx
      .select({ id: photos.id })
      .from(photos)
      .where(eq(photos.fileId, photo.fileId))
      .limit(1);
    const [file] = other
      ? []
      : await tx
          .delete(files)
          .where(eq(files.id, photo.fileId))
          .returning({ path: files.path });
    await writeDiary(context, tx, {
      companyId: user.companyId,
      jobId: photo.jobId,
      kind: "file",
      author: user,
      text: `Photo removed: ${STAGE_WORDS[photo.stage].toLowerCase()}.`,
    });
    return file?.path ?? null;
  });
  if (path) await context.storage.delete(path);
}

/* ---------- Damage notes ---------- */

export function saveDamageNote(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
  stage: "before" | "after",
  input: {
    damageSeen: boolean;
    description: string | null;
    photoIds: string[];
  },
) {
  return context.db.transaction(async (tx) => {
    const { job, report } = await openReportOf(context, tx, user, jobId);
    if (input.damageSeen && !input.description) {
      throw badRequest("Check the marked fields.", {
        description:
          "Say what the damage is and where, so the office can show it later.",
      });
    }
    const own =
      input.photoIds.length > 0
        ? await tx
            .select({ id: photos.id })
            .from(photos)
            .where(
              and(eq(photos.jobId, jobId), inArray(photos.id, input.photoIds)),
            )
        : [];
    if (own.length !== new Set(input.photoIds).size) {
      throw badRequest("Check the marked fields.", {
        photoIds: "Choose photos of this job.",
      });
    }
    const before = (
      await tx
        .select()
        .from(damageNotes)
        .where(and(eq(damageNotes.jobId, jobId), eq(damageNotes.stage, stage)))
    )[0];
    const values = {
      damageSeen: input.damageSeen,
      description: input.damageSeen ? input.description : null,
      recordedBy: user.id,
      recordedAt: context.now(),
    };
    const [note] = before
      ? await tx
          .update(damageNotes)
          .set(values)
          .where(eq(damageNotes.id, before.id))
          .returning()
      : await tx
          .insert(damageNotes)
          .values({
            ...values,
            companyId: user.companyId,
            jobId,
            stage,
            createdAt: context.now(),
          })
          .returning();
    if (!note) throw new Error("The damage note was not saved.");
    await tx
      .delete(damageNotePhotos)
      .where(eq(damageNotePhotos.noteId, note.id));
    if (input.damageSeen && own.length > 0) {
      await tx.insert(damageNotePhotos).values(
        own.map((photo) => ({
          companyId: user.companyId,
          noteId: note.id,
          photoId: photo.id,
        })),
      );
    }
    const when = stage === "before" ? "before cleaning" : "after cleaning";
    const changed =
      !before ||
      before.damageSeen !== note.damageSeen ||
      before.description !== note.description;
    if (changed) {
      await writeDiary(context, tx, {
        companyId: user.companyId,
        jobId,
        kind: "note",
        author: user,
        text: note.damageSeen
          ? `Damage noted ${when}: ${note.description}`
          : `No damage ${when}.`,
      });
    }
    const view = await describeReport(tx, job, report);
    return { damage: view.damage[stage], missing: view.missing };
  });
}

/* ---------- Trap size ---------- */

/**
 * The technician measures a trap the crew only estimated, or corrects one.
 * The price stays as it is: the diary tells the office to check it.
 */
export async function confirmTrapSize(
  context: AppContext,
  user: CurrentUser,
  trapId: string,
  capacityGallons: number,
) {
  return context.db.transaction(async (tx) => {
    const trap = await requireTrap(tx, user.companyId, trapId);
    const [visit] = await tx
      .select({ jobId: bookings.jobId })
      .from(bookings)
      .innerJoin(jobs, eq(jobs.id, bookings.jobId))
      .where(
        and(
          eq(bookings.companyId, user.companyId),
          eq(bookings.technicianId, user.id),
          inArray(bookings.status, LIVE_STATUSES),
          eq(jobs.locationId, trap.locationId),
        ),
      )
      .orderBy(desc(bookings.startsAt))
      .limit(1);
    if (!visit?.jobId) throw notFound("This trap is not at one of your jobs.");
    const [updated] = await tx
      .update(traps)
      .set({ capacityGallons, capacityEstimated: false })
      .where(eq(traps.id, trap.id))
      .returning();
    const was =
      trap.capacityGallons === capacityGallons
        ? ""
        : ` Was ${trap.capacityGallons} gallons${trap.capacityEstimated ? ", estimated" : ""}: check the price.`;
    await writeDiary(context, tx, {
      companyId: user.companyId,
      jobId: visit.jobId,
      kind: "note",
      author: user,
      text: `Trap ${trap.number} measured at ${capacityGallons} gallons.${was}`,
    });
    return {
      trap: {
        id: trap.id,
        number: trap.number,
        kind: trap.kind,
        capacityGallons: updated?.capacityGallons ?? capacityGallons,
        capacityEstimated: false,
      },
    };
  });
}

/* ---------- Signatures ---------- */

export function saveSignature(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
  role: SignatureRole,
  name: string,
  file: UploadedFile,
) {
  return context.db.transaction(async (tx) => {
    await openReportOf(context, tx, user, jobId);
    const saved = await saveFile(context, tx, {
      companyId: user.companyId,
      uploadedBy: user.id,
      ...file,
      originalName: `${role} signature.png`,
    });
    const [before] = await tx
      .select()
      .from(signatures)
      .where(and(eq(signatures.jobId, jobId), eq(signatures.role, role)));
    const values = {
      name,
      fileId: saved.id,
      signedBy: user.id,
      signedAt: context.now(),
    };
    if (before) {
      await tx
        .update(signatures)
        .set(values)
        .where(eq(signatures.id, before.id));
    } else {
      await tx.insert(signatures).values({
        ...values,
        companyId: user.companyId,
        jobId,
        role,
        createdAt: context.now(),
      });
    }
    return { signature: { role, ...values } };
  });
}

/* ---------- Completing the job ---------- */

/**
 * What else happens when a job is completed, in the same transaction:
 * module 6 adds the gallons to the truck load and makes the manifest,
 * module 7 sends the invoice.
 */
export type CompletionStep = (
  context: AppContext,
  tx: Transaction,
  input: {
    company: Company;
    job: Job;
    booking: Booking;
    report: Report;
    gallons: ReturnType<typeof gallonsOf>;
    author: Author;
    /** "Take payment": the technician takes the payment next. */
    takePayment: boolean;
  },
) => Promise<void>;
export const completionSteps: CompletionStep[] = [];

export async function completeVisit(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
  input: { openForBusiness: boolean; takePayment?: boolean },
) {
  await context.db.transaction(async (tx) => {
    const booking = await ownVisit(tx, user, jobId, "write");
    const job = await lockOpenJob(tx, user.companyId, jobId);
    if (job.status !== "in_progress") {
      throw conflict("Start the job first.", undefined, "not_started");
    }
    const report = await ensureReport(context, tx, job, user.id);
    if (report.status !== "in_progress") {
      throw conflict(
        "This report is signed and locked.",
        undefined,
        "report_locked",
      );
    }
    const view = await describeReport(tx, job, report);
    const missing = [...view.missing];
    // A form without the customer's signature never asks for it.
    const customerSigns = view.questions.find(
      (item) => item.role === "customer",
    );
    if (input.openForBusiness && customerSigns && !view.signatures.customer) {
      missing.push({
        key: SYSTEM_KEYS.customerSignature,
        position: customerSigns.position,
        text: "Customer signature: the restaurant is open, so the person there signs",
      });
    }
    if (missing.length > 0) {
      throw new ApiError(
        409,
        "report_incomplete",
        missing.length === 1
          ? `One answer is missing: ${missing[0]?.text}.`
          : `${missing.length} answers are missing. The first: ${missing[0]?.text}.`,
        { details: { missing } },
      );
    }
    const questions = await questionsOf(tx, report.versionId);
    const answered = await answeredOf(tx, report, questions);
    const gallons = gallonsOf(questions, answered.values);
    const result = answered.values.get(SYSTEM_KEYS.serviceResult);
    const now = context.now();
    const [locked] = await tx
      .update(serviceReports)
      .set({
        status: "held",
        lockedAt: now,
        completedBy: user.id,
        totalGallons: gallons.totalGallons,
        grayWaterGallons: gallons.grayWaterGallons,
        fogGallons: gallons.fogGallons,
        result: typeof result === "string" ? result : null,
        openForBusiness: input.openForBusiness,
      })
      .where(eq(serviceReports.id, report.id))
      .returning();
    await tx
      .update(bookings)
      .set({ status: "done", finishedAt: now })
      .where(eq(bookings.id, booking.id));
    await setStatus(
      context,
      tx,
      job,
      "completed",
      user,
      `Completed on site.${gallons.totalGallons > 0 ? ` ${gallons.totalGallons} gallons removed.` : ""} Service report signed and locked.`,
      { closedAt: now },
    );
    const company = await loadCompany(tx, user.companyId);
    for (const step of completionSteps) {
      await step(context, tx, {
        company,
        job,
        booking,
        report: locked ?? report,
        gallons,
        author: user,
        takePayment: input.takePayment ?? false,
      });
    }
  });
  // The PDF is made from the locked record. When it fails, it is made again
  // the first time someone opens it.
  await storeReportPdf(context, user.companyId, jobId).catch((error: unknown) =>
    context.logger.error({ error, jobId }, "service report PDF failed"),
  );
  return readSummary(context, user, jobId);
}

/** Where the invoice stands, in words a technician may read. */
function techInvoiceWords(invoice: InvoiceSummary): string {
  if (invoice.onItsWay) {
    return `The payment of invoice ${invoice.label} is on its way.`;
  }
  switch (invoice.state) {
    case "draft":
      return invoice.heldUntil
        ? `Invoice ${invoice.label} waits for the payment.`
        : `Invoice ${invoice.label} is with the office.`;
    case "void":
      return `Invoice ${invoice.label} is void.`;
    case "paid":
      return `Invoice ${invoice.label} is paid.`;
    case "part_paid":
      return `Invoice ${invoice.label} is part paid and went to the customer.`;
    case "due":
    case "overdue":
      return `Invoice ${invoice.label} went to the customer.`;
  }
}

/** What the Done screen shows. */
export async function readSummary(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
) {
  const { db } = context;
  const booking = await ownVisit(db, user, jobId, "read");
  const job = await requireJob(db, user.companyId, jobId);
  const report = await reportOf(db, jobId);
  const company = await loadCompany(db, user.companyId);
  const location = await requireLocationOf(db, job);
  const view = report ? await describeReport(db, job, report) : null;
  const today = todayOf(context, company);
  const rows = await bookingsBetween(db, company, today, addDays(today, 1), {
    technicianId: user.id,
  });
  const next = (
    await describeBookings(
      db,
      company,
      rows.filter(
        (row) => LIVE_STATUSES.includes(row.status) && row.id !== booking.id,
      ),
    )
  )[0];
  const invoice = await billingOfJob(db, jobId, today);
  return {
    job: { id: job.id, number: job.number, status: job.status },
    location: { name: location.name },
    /** Without amounts: the technician sees money only on the payment screen. */
    invoice: invoice && {
      label: invoice.label,
      state: invoice.state,
      held: invoice.status === "draft" && invoice.heldUntil !== null,
      words: techInvoiceWords(invoice),
    },
    finishedAt: booking.finishedAt,
    timeZone: company.timeZone,
    report: view
      ? {
          status: view.report.status,
          answered: view.progress.answered,
          total: view.progress.total,
          photos: view.photos.length,
          signatures: (["hauler", "customer"] as const).flatMap((role) => {
            const signature = view.signatures[role];
            return signature ? [{ role, name: signature.name }] : [];
          }),
        }
      : null,
    gallons: {
      total: report?.totalGallons ?? view?.gallons.totalGallons ?? 0,
      grayWater: report?.grayWaterGallons ?? null,
      fog: report?.fogGallons ?? null,
    },
    next: next
      ? {
          jobId: next.jobId,
          kind: next.kind,
          location: next.location,
          address: next.address,
          city: next.city,
          startsAt: next.startsAt,
          status: next.status,
          estimatedGallons: next.estimatedGallons,
          note: next.note,
        }
      : null,
  };
}

/* ---------- The office ---------- */

export async function readJobReport(
  context: AppContext,
  companyId: string,
  jobId: string,
) {
  const { db } = context;
  const job = await requireJob(db, companyId, jobId);
  const company = await loadCompany(db, companyId);
  const report = await reportOf(db, jobId);
  return {
    timeZone: company.timeZone,
    ...(report
      ? await describeReport(db, job, report)
      : { report: null, questions: [], photos: await photosOf(db, jobId) }),
  };
}

async function photosOf(executor: Executor, jobId: string) {
  return executor
    .select({
      id: photos.id,
      questionId: photos.questionId,
      stage: photos.stage,
      fileId: photos.fileId,
      caption: photos.caption,
      takenAt: photos.takenAt,
      takenBy: users.name,
      source: photos.source,
      latitude: photos.latitude,
      longitude: photos.longitude,
      position: photos.position,
    })
    .from(photos)
    .leftJoin(users, eq(users.id, photos.takenBy))
    .where(eq(photos.jobId, jobId))
    .orderBy(asc(photos.stage), asc(photos.position), asc(photos.takenAt));
}

/** The photos page of the job card. */
export async function readJobPhotos(
  context: AppContext,
  companyId: string,
  jobId: string,
) {
  const { db } = context;
  const job = await requireJob(db, companyId, jobId);
  const company = await loadCompany(db, companyId);
  const report = await reportOf(db, jobId);
  const view = report ? await describeReport(db, job, report) : null;
  const questionOf = (stage: PhotoStage) =>
    view?.questions.find((item) => item.stage === stage) ?? null;
  return {
    timeZone: company.timeZone,
    locked: report ? report.status !== "in_progress" : false,
    reportStarted: report !== null,
    photos: view?.photos ?? (await photosOf(db, jobId)),
    damage: view?.damage ?? { before: null, after: null },
    questions: {
      before: questionOf("before")?.position ?? null,
      after: questionOf("after")?.position ?? null,
      work_area: questionOf("work_area")?.position ?? null,
    },
  };
}

/** "Add photos from the office": for photos a customer emails in. */
export async function addOfficePhoto(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
  input: { stage: PhotoStage; caption: string | null },
  file: UploadedFile,
) {
  return context.db.transaction(async (tx) => {
    await requireJob(tx, user.companyId, jobId);
    const saved = await saveFile(context, tx, {
      companyId: user.companyId,
      uploadedBy: user.id,
      ...file,
    });
    const [photo] = await tx
      .insert(photos)
      .values({
        companyId: user.companyId,
        jobId,
        stage: input.stage,
        fileId: saved.id,
        caption: input.caption,
        takenAt: context.now(),
        takenBy: user.id,
        source: "office",
        position: await nextPosition(tx, jobId, input.stage),
        createdAt: context.now(),
      })
      .returning();
    await writeDiary(context, tx, {
      companyId: user.companyId,
      jobId,
      kind: "file",
      author: user,
      text: `${photoText(input.stage, input.caption)} Added from the office.`,
    });
    return { photo };
  });
}

/** Every photo of a job in one zip file. */
export async function zipJobPhotos(
  context: AppContext,
  companyId: string,
  jobId: string,
): Promise<{ name: string; data: Buffer }> {
  const job = await requireJob(context.db, companyId, jobId);
  const list = await photosOf(context.db, jobId);
  const entries = [];
  for (const [index, photo] of list.entries()) {
    const stored = await readStored(context, photo.fileId).catch(() => null);
    if (!stored) continue;
    const extension =
      stored.type === "image/png"
        ? "png"
        : stored.type === "image/webp"
          ? "webp"
          : "jpg";
    entries.push({
      name: `${String(index + 1).padStart(2, "0")} ${STAGE_WORDS[photo.stage]}${photo.caption ? `, ${photo.caption}` : ""}.${extension}`,
      data: stored.data,
      modified: photo.takenAt,
    });
  }
  return { name: `job-${job.number}-photos.zip`, data: zipOf(entries) };
}

/* ---------- The PDF ---------- */

async function buildPdf(context: AppContext, companyId: string, jobId: string) {
  const { db } = context;
  const job = await requireJob(db, companyId, jobId);
  const report = await reportOf(db, jobId);
  if (!report) throw notFound("The technician has not started the report.");
  const company = await loadCompany(db, companyId);
  const location = await requireLocationOf(db, job);
  const view = await describeReport(db, job, report);
  const data = await reportPdf(context, company, { job, location, view });
  return { job, report, data };
}

/** Makes the PDF of a locked report once and keeps it. */
export async function storeReportPdf(
  context: AppContext,
  companyId: string,
  jobId: string,
): Promise<string | null> {
  const { job, report, data } = await buildPdf(context, companyId, jobId);
  if (report.status === "in_progress") return null;
  if (report.pdfFileId) return report.pdfFileId;
  return context.db.transaction(async (tx) => {
    // Two calls at once: the first one keeps its PDF.
    const [current] = await tx
      .select({ pdfFileId: serviceReports.pdfFileId })
      .from(serviceReports)
      .where(eq(serviceReports.id, report.id))
      .for("update");
    if (current?.pdfFileId) return current.pdfFileId;
    const saved = await saveFile(context, tx, {
      companyId,
      uploadedBy: null,
      data,
      type: "application/pdf",
      originalName: `Service report, job ${job.number}.pdf`,
    });
    await tx
      .update(serviceReports)
      .set({ pdfFileId: saved.id })
      .where(eq(serviceReports.id, report.id));
    await writeDiary(context, tx, {
      companyId,
      jobId,
      kind: "file",
      author: SYSTEM,
      text: "Service report PDF made.",
      fileId: saved.id,
    });
    return saved.id;
  });
}

/**
 * The kept PDF of a locked report, made now inside this transaction when it
 * is missing. For changes that hold the report row, like a payment that
 * releases the report: a second transaction would wait for this one.
 */
export async function reportPdfIn(
  context: AppContext,
  tx: Transaction,
  companyId: string,
  jobId: string,
): Promise<string | null> {
  const job = await requireJob(tx, companyId, jobId);
  const [report] = await tx
    .select()
    .from(serviceReports)
    .where(eq(serviceReports.jobId, jobId))
    .for("update");
  if (!report || report.status === "in_progress") return null;
  if (report.pdfFileId) return report.pdfFileId;
  const company = await loadCompany(tx, companyId);
  const location = await requireLocationOf(tx, job);
  const view = await describeReport(tx, job, report);
  const data = await reportPdf(context, company, { job, location, view });
  const saved = await saveFile(context, tx, {
    companyId,
    uploadedBy: null,
    data,
    type: "application/pdf",
    originalName: `Service report, job ${job.number}.pdf`,
  });
  await tx
    .update(serviceReports)
    .set({ pdfFileId: saved.id })
    .where(eq(serviceReports.id, report.id));
  await writeDiary(context, tx, {
    companyId,
    jobId,
    kind: "file",
    author: SYSTEM,
    text: "Service report PDF made.",
    fileId: saved.id,
  });
  return saved.id;
}

/** The PDF for the office: the kept one, or a draft while it is filled in. */
export async function officeReportPdf(
  context: AppContext,
  companyId: string,
  jobId: string,
): Promise<{ name: string; data: Buffer }> {
  await requireJob(context.db, companyId, jobId);
  const report = await reportOf(context.db, jobId);
  if (report && report.status !== "in_progress") {
    const fileId =
      report.pdfFileId ?? (await storeReportPdf(context, companyId, jobId));
    const stored = fileId ? await readStored(context, fileId) : null;
    if (stored) return { name: stored.name, data: stored.data };
  }
  const { job, data } = await buildPdf(context, companyId, jobId);
  return { name: `Service report, job ${job.number}, draft.pdf`, data };
}

/** For the job card and the steps on the phone. */
export type { Question };
