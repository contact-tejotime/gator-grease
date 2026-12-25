import { EmptyState, Grid, Photo, Pill } from "@/components/ui";
import { dateTime } from "@/lib/format";
import {
  answerText,
  REPORT_STATUS,
  type DamageNote,
  type JobPhoto,
  type ReportQuestion,
  type ReportView,
} from "@/lib/forms";
import { routes } from "@/lib/routes";

/** The service report tab of the job card: read only, as the phone saved it. */
export function JobReport({
  jobId,
  view,
}: {
  jobId: string;
  view: ReportView;
}) {
  const { report, timeZone } = view;
  if (!report) {
    return (
      <div className="card">
        <EmptyState title="The report has not started">
          It opens on the technician&apos;s phone when they start the job on
          site.
        </EmptyState>
      </div>
    );
  }
  const status = REPORT_STATUS[report.status];
  const progress = view.progress ?? { answered: 0, total: 0, next: null };
  const photos = view.photos;
  return (
    <div className="split">
      <div className="stack split__main">
        <div className="card card--flush">
          <div className="card__header">
            <h2>
              {report.form}, version {report.version}
            </h2>
            <Pill tone={status.tone}>{status.label}</Pill>
          </div>
          {view.questions.map((question) => (
            <QuestionRow
              key={question.id}
              question={question}
              photos={photos.filter(
                (photo) =>
                  photo.questionId === question.id ||
                  (question.stage !== null &&
                    photo.source === "office" &&
                    photo.stage === question.stage),
              )}
              damage={
                question.stage === "before" || question.stage === "after"
                  ? (view.damage?.[question.stage] ?? null)
                  : null
              }
              signature={
                question.role
                  ? (view.signatures?.[question.role] ?? null)
                  : null
              }
              timeZone={timeZone}
            />
          ))}
        </div>
      </div>
      <div className="stack split__side">
        <div className="card stack">
          <h2>Report</h2>
          <p>
            {report.status === "in_progress"
              ? `${progress.answered} of ${progress.total} answered${progress.next ? `. Next: question ${progress.next}.` : "."}`
              : `Signed and locked ${report.lockedAt ? dateTime(report.lockedAt, timeZone) : ""}${report.completedBy ? ` by ${report.completedBy}` : ""}.`}
          </p>
          <p className="muted">
            Started {dateTime(report.startedAt, timeZone)}
            {report.startedBy ? ` by ${report.startedBy}` : ""}.
            {report.openForBusiness === true &&
              " The restaurant was open during the service."}
            {report.openForBusiness === false &&
              " The restaurant was closed during the service."}
          </p>
          {/* A file from the API, not a page: a plain link opens it. */}
          <a
            className="btn btn--secondary"
            href={routes.reportPdf(jobId)}
            target="_blank"
            rel="noreferrer"
          >
            {report.status === "in_progress" ? "Draft PDF" : "Report PDF"}
          </a>
          <p className="muted">
            {report.status === "sent"
              ? "The customer has the report."
              : "The customer gets the report when the invoice is paid in full."}
          </p>
        </div>
        <div className="card stack">
          <h2>Gallons</h2>
          <Grid min={90} gap={8}>
            <Figure
              label="Total removed"
              value={report.totalGallons ?? view.gallons?.totalGallons ?? 0}
            />
            <Figure
              label="Gray water"
              value={
                report.grayWaterGallons ??
                view.gallons?.grayWaterGallons ??
                null
              }
            />
            <Figure
              label="FOG"
              value={report.fogGallons ?? view.gallons?.fogGallons ?? null}
            />
          </Grid>
          {report.result && <p>Result: {report.result}.</p>}
        </div>
        {view.missing && view.missing.length > 0 && (
          <div className="card stack">
            <h2>Still to answer</h2>
            <ul className="plain-list stack gap-4">
              {view.missing.map((item) => (
                <li key={item.key}>
                  {item.position}. {item.text}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

function Figure({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="stack gap-4">
      <span className="label">{label}</span>
      <b className="text-md">
        {value === null ? "Not yet" : `${value.toLocaleString("en-US")} gal`}
      </b>
    </div>
  );
}

function QuestionRow({
  question,
  photos,
  damage,
  signature,
  timeZone,
}: {
  question: ReportQuestion;
  photos: JobPhoto[];
  damage: DamageNote | null;
  signature: { name: string; fileId: string; signedAt: string } | null;
  timeZone: string;
}) {
  const answer = answerText(question);
  return (
    <div className="list-row list-row--compact">
      <div className="stack gap-6" style={{ flex: "1 1 240px", minWidth: 0 }}>
        <div>
          <b>
            {question.position}. {question.text}
          </b>
          {question.skipped ? (
            <span className="subline">Skipped by the answer before it.</span>
          ) : question.type === "photo" ? (
            <span className="subline">
              {photos.length === 0
                ? "No photos yet."
                : `${photos.length} ${photos.length === 1 ? "photo" : "photos"}.`}
            </span>
          ) : question.type === "signature" ? (
            <span className="subline">
              {signature
                ? `${signature.name}, ${dateTime(signature.signedAt, timeZone)}.`
                : "Not signed yet."}
            </span>
          ) : (
            <span className="subline pre-line break-word">
              {answer ||
                (question.required ? "Not answered yet." : "Left empty.")}
            </span>
          )}
        </div>
        {photos.length > 0 && (
          <div className="row">
            {photos.map((photo, index) => (
              <Photo
                key={photo.id}
                fileId={photo.fileId}
                alt={photo.caption ?? `${question.text}, photo ${index + 1}`}
              />
            ))}
          </div>
        )}
        {signature && (
          <Photo
            fileId={signature.fileId}
            alt={`Signature of ${signature.name}`}
            width={180}
            height={60}
          />
        )}
        {damage && (
          <span className={damage.damageSeen ? "card card--notice" : "muted"}>
            {damage.damageSeen
              ? `Damage noted: ${damage.description ?? ""}`
              : "No damage noted."}
          </span>
        )}
      </div>
      {!question.skipped && (question.answered || question.required) && (
        <Pill tone={question.answered ? "green" : "neutral"}>
          {question.answered ? "Done" : "Waiting"}
        </Pill>
      )}
    </div>
  );
}
