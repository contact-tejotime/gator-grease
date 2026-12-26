import { and, asc, eq, inArray } from "drizzle-orm";
import { localDate } from "../../lib/dates.ts";
import { createForm } from "../../modules/reports/forms.ts";
import { STARTER_FORM, SYSTEM_KEYS } from "../../modules/reports/questions.ts";
import type { Storage } from "../../storage/storage.ts";
import type { Transaction } from "../client.ts";
import {
  bookings,
  damageNotePhotos,
  damageNotes,
  files,
  formQuestions,
  formVersions,
  jobDiary,
  jobs,
  jobTemplates,
  locations,
  photos,
  reportAnswers,
  serviceReports,
  signatures,
  traps,
  users,
} from "../schema/index.ts";
import { signaturePicture, trapPhoto } from "./pictures.ts";
import { TIME_ZONE } from "./story.ts";

/*
 * Module 5: the service report form of the design, the signed reports of the
 * finished visits, and the report Luis is filling in at Palm Diner (job 17).
 */

type Question = typeof formQuestions.$inferSelect;
type AnswerValue = string | number | string[];

const minutes = (date: Date, count: number) =>
  new Date(date.getTime() + count * 60_000);

const FINDINGS: Record<number, string> = {
  4: "Heavy grease for two months. Ask the kitchen to scrape plates before washing.",
  9: "Outlet tee is loose. Recommend a repair quote.",
  12: "Grease cap thicker than usual after the holiday weekend.",
};

export async function addSampleReports(
  tx: Transaction,
  companyId: string,
  storage: Storage,
): Promise<void> {
  const people = await tx
    .select()
    .from(users)
    .where(eq(users.companyId, companyId));
  const person = (id: string | null) => {
    const found = people.find((item) => item.id === id);
    if (!found) throw new Error("The sample data has no such technician.");
    return found;
  };
  const mitul = people.find((item) => item.name === "Mitul");
  if (!mitul) throw new Error("The sample data has no admin.");
  const start = Date.now() - 60_000;

  /* ---------- The form, on the cleaning templates ---------- */
  const form = await createForm(
    { now: () => new Date(start) },
    tx,
    companyId,
    mitul.id,
    { name: STARTER_FORM.name, badge: STARTER_FORM.badge },
  );
  await tx
    .update(jobTemplates)
    .set({ formId: form.id })
    .where(
      and(
        eq(jobTemplates.companyId, companyId),
        inArray(jobTemplates.name, [
          "Commercial grease trap cleaning",
          "Emergency backup",
        ]),
      ),
    );
  const [version] = await tx
    .select()
    .from(formVersions)
    .where(eq(formVersions.formId, form.id));
  if (!version) throw new Error("The form has no version.");
  const questions = await tx
    .select()
    .from(formQuestions)
    .where(eq(formQuestions.versionId, version.id))
    .orderBy(asc(formQuestions.position));
  const question = (key: string) => {
    const found = questions.find((item) => item.key === key);
    if (!found) throw new Error(`The form has no ${key} question.`);
    return found;
  };

  /* ---------- Pictures, saved once and shown by many visits ---------- */
  const written: string[] = [];
  const picture = async (data: Buffer, name: string) => {
    const { path, sizeBytes } = await storage.put(data, {
      companyId,
      extension: "png",
    });
    written.push(path);
    const [file] = await tx
      .insert(files)
      .values({
        companyId,
        path,
        originalName: name,
        contentType: "image/png",
        sizeBytes,
        uploadedBy: null,
        createdAt: new Date(start),
      })
      .returning();
    if (!file) throw new Error(`${name} was not saved.`);
    return file.id;
  };

  try {
    const before: string[] = [];
    const after: string[] = [];
    const workArea: string[] = [];
    for (let variant = 0; variant < 3; variant++) {
      const shift = variant * 23;
      before.push(
        await picture(
          trapPhoto({ dirty: true, shift }),
          `before-${variant}.png`,
        ),
        await picture(
          trapPhoto({ dirty: true, open: true, shift }),
          `before-open-${variant}.png`,
        ),
      );
      after.push(
        await picture(trapPhoto({ open: true, shift }), `after-${variant}.png`),
      );
      workArea.push(
        await picture(
          trapPhoto({ shift: shift + 11 }),
          `work-area-${variant}.png`,
        ),
      );
    }
    const crack = await picture(
      trapPhoto({ dirty: true, crack: true, shift: 30 }),
      "before-crack.png",
    );
    const inked = new Map<string, string>();
    const signatureOf = async (name: string) => {
      let fileId = inked.get(name);
      if (!fileId) {
        fileId = await picture(
          signaturePicture(inked.size + 1),
          `signature-${inked.size + 1}.png`,
        );
        inked.set(name, fileId);
      }
      return fileId;
    };

    /* ---------- The visits ---------- */
    const visits = await tx
      .select({ job: jobs, booking: bookings, location: locations })
      .from(jobs)
      .innerJoin(
        bookings,
        and(eq(bookings.jobId, jobs.id), eq(bookings.kind, "visit")),
      )
      .innerJoin(locations, eq(locations.id, jobs.locationId))
      .where(
        and(
          eq(jobs.companyId, companyId),
          inArray(jobs.status, ["completed", "in_progress"]),
          inArray(bookings.status, ["done", "on_site"]),
        ),
      )
      .orderBy(asc(jobs.number));
    const trapRows = await tx
      .select()
      .from(traps)
      .where(eq(traps.companyId, companyId))
      .orderBy(asc(traps.number));

    for (const { job, booking, location } of visits) {
      const technician = person(booking.technicianId);
      const startedAt = booking.startedAt ?? booking.startsAt;
      const finishedAt = booking.finishedAt ?? booking.endsAt;
      const done = job.status === "completed";
      const atPlace = trapRows.filter(
        (trap) => trap.locationId === location.id,
      );
      const gallons = job.estimatedGallons;
      // Job 17: 48 gallons from each trap, as in the design.
      const firstTrap = atPlace.length > 1 ? Math.ceil(gallons / 2) : gallons;
      const otherTraps = atPlace.length > 1 ? gallons - firstTrap : null;
      const grayWater = job.number === 17 ? 70 : Math.round(gallons * 0.72);
      const fog = gallons - grayWater;
      const open = done && job.number % 3 !== 0;

      const [report] = await tx
        .insert(serviceReports)
        .values({
          companyId,
          jobId: job.id,
          versionId: version.id,
          status: done ? "held" : "in_progress",
          totalGallons: done ? gallons : null,
          grayWaterGallons: done ? grayWater : null,
          fogGallons: done ? fog : null,
          result: done ? "Completed" : null,
          openForBusiness: done ? open : null,
          startedBy: technician.id,
          completedBy: done ? technician.id : null,
          lockedAt: done ? finishedAt : null,
          createdAt: startedAt,
        })
        .returning();
      if (!report)
        throw new Error(`The report of job ${job.number} was not saved.`);

      /* Photos */
      const variant = job.number % 3;
      const shots: (typeof photos.$inferInsert)[] = [];
      const shoot = (
        key: string,
        stage: "before" | "after" | "work_area",
        fileIds: string[],
        takenAt: Date,
      ) =>
        fileIds.forEach((fileId, index) =>
          shots.push({
            companyId,
            jobId: job.id,
            questionId: question(key).id,
            stage,
            fileId,
            caption: null,
            takenAt: minutes(takenAt, index),
            takenBy: technician.id,
            source: "technician",
            position: index + 1,
            createdAt: minutes(takenAt, index),
          }),
        );
      const beforeShots = before.slice(variant * 2, variant * 2 + 2);
      shoot(
        SYSTEM_KEYS.beforePhotos,
        "before",
        done ? beforeShots : [...beforeShots, crack],
        minutes(startedAt, 4),
      );
      if (done) {
        shoot(
          SYSTEM_KEYS.afterPhotos,
          "after",
          [after[variant] ?? crack],
          minutes(finishedAt, -16),
        );
        shoot(
          SYSTEM_KEYS.workAreaPhotos,
          "work_area",
          [workArea[variant] ?? crack],
          minutes(finishedAt, -8),
        );
      }
      const saved = await tx.insert(photos).values(shots).returning();

      /* Answers, in the order of the form */
      const answers: { question: Question; value: AnswerValue; at: Date }[] =
        [];
      const last = done ? questions.length : 13;
      for (const item of questions.slice(0, last)) {
        const value = answerOf(item, {
          date: localDate(startedAt, TIME_ZONE),
          technician: technician.name,
          tank: 120 + ((job.number * 37) % 380),
          places: atPlace.map(
            (trap) =>
              `Trap ${trap.number}: ${(trap.position ?? "in the kitchen").toLowerCase()}, lid in good shape.`,
          ),
          grease: job.number === 17 ? 3 : 2 + (job.number % 3),
          sludge: 1 + (job.number % 2),
          firstTrap,
          otherTraps,
          grayWater,
          fog,
          findings: FINDINGS[job.number] ?? null,
          customer: location.contactName ?? "Manager on duty",
        });
        if (value === null) continue;
        const position = item.position;
        answers.push({
          question: item,
          value,
          at: done
            ? minutes(
                startedAt,
                Math.round(
                  (position * (finishedAt.getTime() - startedAt.getTime())) /
                    60_000 /
                    (questions.length + 1),
                ),
              )
            : minutes(startedAt, position * 2),
        });
      }
      if (answers.length > 0) {
        await tx.insert(reportAnswers).values(
          answers.map((answer) => ({
            companyId,
            reportId: report.id,
            questionId: answer.question.id,
            value: answer.value,
            answeredBy: technician.id,
            answeredAt: answer.at,
          })),
        );
      }

      /* Damage notes and signatures */
      if (done) {
        await tx.insert(damageNotes).values(
          (["before", "after"] as const).map((stage) => ({
            companyId,
            jobId: job.id,
            stage,
            damageSeen: false,
            description: null,
            recordedBy: technician.id,
            recordedAt:
              stage === "before"
                ? minutes(startedAt, 6)
                : minutes(finishedAt, -14),
          })),
        );
        await tx.insert(signatures).values([
          {
            companyId,
            jobId: job.id,
            role: "hauler" as const,
            name: technician.name,
            fileId: await signatureOf(technician.name),
            signedBy: technician.id,
            signedAt: minutes(finishedAt, -3),
          },
          ...(open
            ? [
                {
                  companyId,
                  jobId: job.id,
                  role: "customer" as const,
                  name: location.contactName ?? "Manager on duty",
                  fileId: await signatureOf(
                    location.contactName ?? "Manager on duty",
                  ),
                  signedBy: technician.id,
                  signedAt: minutes(finishedAt, -2),
                },
              ]
            : []),
        ]);
      } else {
        // Luis found a cracked tile before he opened anything.
        const crackShot = saved.find((shot) => shot.fileId === crack);
        const recordedAt = minutes(startedAt, 8);
        const description = "Cracked floor tile left of trap 1. See photo 3.";
        const [note] = await tx
          .insert(damageNotes)
          .values({
            companyId,
            jobId: job.id,
            stage: "before",
            damageSeen: true,
            description,
            recordedBy: technician.id,
            recordedAt,
          })
          .returning();
        if (note && crackShot) {
          await tx.insert(damageNotePhotos).values({
            companyId,
            noteId: note.id,
            photoId: crackShot.id,
          });
        }
        await tx.insert(jobDiary).values([
          ...saved.map((shot) => ({
            companyId,
            jobId: job.id,
            createdAt: shot.takenAt,
            kind: "file" as const,
            author: technician.name,
            authorId: technician.id,
            text: "Photo added: before cleaning.",
          })),
          {
            companyId,
            jobId: job.id,
            createdAt: recordedAt,
            kind: "note" as const,
            author: technician.name,
            authorId: technician.id,
            text: `Damage noted before cleaning: ${description}`,
          },
        ]);
      }
    }
  } catch (error) {
    await Promise.all(written.map((path) => storage.delete(path)));
    throw error;
  }
}

/** What the technician typed or ticked for one question of the design. */
function answerOf(
  question: Question,
  visit: {
    date: string;
    technician: string;
    tank: number;
    places: string[];
    grease: number;
    sludge: number;
    firstTrap: number;
    otherTraps: number | null;
    grayWater: number;
    fog: number;
    findings: string | null;
    customer: string;
  },
): AnswerValue | null {
  switch (question.key) {
    case SYSTEM_KEYS.removalDate:
      return visit.date;
    case SYSTEM_KEYS.driverName:
    case SYSTEM_KEYS.haulerName:
      return visit.technician;
    case SYSTEM_KEYS.tankGallons:
      return visit.tank;
    case SYSTEM_KEYS.trap1Gallons:
      return visit.firstTrap;
    case SYSTEM_KEYS.otherTrapsGallons:
      return visit.otherTraps;
    case SYSTEM_KEYS.grayWaterGallons:
      return visit.grayWater;
    case SYSTEM_KEYS.fogGallons:
      return visit.fog;
    case SYSTEM_KEYS.serviceResult:
      return "Completed";
    case SYSTEM_KEYS.findings:
      return visit.findings;
    case SYSTEM_KEYS.customerName:
      return visit.customer;
  }
  // Photos, signatures and the total are not typed.
  switch (question.type) {
    case "multiple_choice":
      return question.choices;
    case "long_text":
      return visit.places.join("\n");
    case "number":
      if (question.text.startsWith("Grease")) return visit.grease;
      if (question.text.startsWith("Sludge")) return visit.sludge;
      return null;
    default:
      return null;
  }
}
