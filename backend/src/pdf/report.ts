import type { AppContext } from "../context.ts";
import type { locations } from "../db/schema/index.ts";
import { dateLabel, localDate, timeLabel } from "../lib/dates.ts";
import type { Company } from "../modules/company/company.ts";
import { readStored } from "../modules/files/stored.ts";
import type { Job } from "../modules/jobs/service.ts";
import type { ReportView } from "../modules/reports/service.ts";
import { loadLogo, Paper } from "./document.ts";
import { printable } from "./text.ts";

/*
 * The branded service report: the pickup, the measurements, the checks, the
 * photos and the signatures, in the order of the form. Photos filed as
 * "other" stay on the job and are not printed.
 */

type Location = typeof locations.$inferSelect;

/** Reads a stored picture. A missing one is left out of the PDF. */
const picture = (context: Pick<AppContext, "db" | "storage">, fileId: string) =>
  readStored(context, fileId).then(
    (file) => file?.data ?? null,
    () => null,
  );

export async function reportPdf(
  context: Pick<AppContext, "db" | "storage">,
  company: Company,
  input: { job: Job; location: Location; view: ReportView },
): Promise<Buffer> {
  const { job, location, view } = input;
  const zone = company.timeZone;
  const day = (moment: Date) => dateLabel(localDate(moment, zone));
  const when = (moment: Date) => `${day(moment)}, ${timeLabel(moment, zone)}`;
  const paper = new Paper(
    company,
    await loadLogo(context, company),
    `${view.report.form}, job ${job.number}`,
  );
  const locked = view.report.lockedAt;
  paper.title(
    view.report.form,
    `Job ${job.number}, ${location.name}. ${
      locked
        ? `Signed ${when(locked)}${view.report.completedBy ? ` by ${view.report.completedBy}` : ""}.`
        : "Draft: the technician is still filling it in."
    }`,
  );
  paper.facts([
    [
      "Service address",
      `${location.name}\n${location.address}, ${location.city}, ${location.county} County`,
    ],
    ["Job", `${job.number}, ${job.description}`],
    [
      "Service during business hours",
      view.report.openForBusiness === null
        ? null
        : view.report.openForBusiness
          ? "Yes, the restaurant was open"
          : "No, the restaurant was closed",
    ],
    ["Purchase order", job.poNumber],
  ]);

  const answerText = (question: ReportView["questions"][number]) => {
    const { answer } = question;
    if (answer === null) return "Not answered";
    if (question.type === "date" && typeof answer === "string") {
      return dateLabel(answer);
    }
    if (Array.isArray(answer)) return answer.join(", ");
    if (question.type === "number_total") return `${answer} gallons`;
    return String(answer);
  };

  // Short answers sit side by side; longer ones get a block of their own.
  let pending: [string, string][] = [];
  const flush = () => {
    if (pending.length > 0) paper.facts(pending);
    pending = [];
  };

  for (const question of view.questions) {
    if (question.skipped) continue;
    switch (question.type) {
      case "photo": {
        flush();
        paper.heading(question.text);
        const shown = view.photos.filter(
          (photo) =>
            photo.questionId === question.id ||
            (photo.questionId === null &&
              photo.stage === question.stage &&
              photo.stage !== "other"),
        );
        const items = [];
        for (const [index, photo] of shown.entries()) {
          const data = await picture(context, photo.fileId);
          if (!data) continue;
          items.push({
            data,
            caption: `${photo.caption ?? `Photo ${index + 1}`}, ${timeLabel(photo.takenAt, zone)}${photo.takenBy ? `, ${photo.takenBy}` : ""}`,
          });
        }
        if (items.length > 0) paper.pictures(items);
        else paper.muted("No photos.");
        const stage = question.stage;
        const note =
          stage === "before" || stage === "after" ? view.damage[stage] : null;
        if (note) {
          paper.text(
            note.damageSeen
              ? `Damage seen ${stage === "before" ? "before cleaning" : "after cleaning"}: ${note.description ?? ""}`
              : `No damage seen ${stage === "before" ? "before cleaning" : "after cleaning"}.`,
          );
        }
        break;
      }
      case "signature": {
        flush();
        const signature =
          question.role === "hauler" || question.role === "customer"
            ? view.signatures[question.role]
            : null;
        paper.heading(question.text);
        if (question.help) paper.muted(question.help);
        if (!signature) {
          paper.muted("Not signed.");
          break;
        }
        const data = await picture(context, signature.fileId);
        const { doc } = paper;
        paper.room(110);
        const top = doc.y + 4;
        if (data) {
          try {
            doc.image(data, doc.page.margins.left, top, { fit: [220, 70] });
          } catch {
            // Not a picture the PDF can hold: the name still shows.
          }
        }
        doc.y = top + 74;
        paper.text(`${signature.name}, ${when(signature.signedAt)}`);
        break;
      }
      case "long_text":
      case "multiple_choice": {
        flush();
        paper.heading(question.text);
        if (question.type === "multiple_choice") {
          const ticked = Array.isArray(question.answer) ? question.answer : [];
          for (const choice of question.choices) {
            paper.text(`${ticked.includes(choice) ? "[x]" : "[  ]"} ${choice}`);
          }
        } else {
          paper.text(answerText(question));
        }
        break;
      }
      default:
        pending.push([question.text, answerText(question)]);
        if (pending.length === 4) flush();
    }
  }
  flush();
  paper.doc.moveDown(0.6);
  paper.muted(
    printable(
      `${company.name} keeps this report with the job. The grease waste manifest for this pickup is a separate document.`,
    ),
  );
  return paper.finish(`${company.name}, service report for job ${job.number}`);
}
