import { EmptyState, Grid, Photo, Pill, TimelineItem } from "@/components/ui";
import { dateTime } from "@/lib/format";
import {
  PHOTO_STAGES,
  type DamageNote,
  type JobPhotos as JobPhotosView,
  type PhotoStage,
} from "@/lib/forms";
import { routes } from "@/lib/routes";
import { PhotoDropZone } from "./PhotoDropZone";

const SECTIONS: { stage: PhotoStage; detail: string }[] = [
  { stage: "before", detail: "Each trap and the area around it, lids on." },
  { stage: "after", detail: "Each trap after cleaning, lids off." },
  { stage: "work_area", detail: "Lids secured and the floor left clean." },
  { stage: "other", detail: "Photos the office added for anything else." },
];

/** Office 4a. The photos tab of the job card. */
export function JobPhotos({
  jobId,
  view,
}: {
  jobId: string;
  view: JobPhotosView;
}) {
  const { photos, timeZone } = view;
  return (
    <div className="split">
      <div className="stack split__main">
        {photos.length === 0 && !view.reportStarted && (
          <div className="card">
            <EmptyState title="No photos yet">
              The technician takes them in the service report on site. You can
              add photos a customer emails in.
            </EmptyState>
          </div>
        )}
        {SECTIONS.map(({ stage, detail }) => {
          const shown = photos.filter((photo) => photo.stage === stage);
          const position =
            stage === "other" ? null : (view.questions[stage] ?? null);
          if (stage === "other" && shown.length === 0) return null;
          if (shown.length === 0 && !view.reportStarted) return null;
          const noteStage =
            stage === "before" || stage === "after" ? stage : null;
          const damage = noteStage ? view.damage[noteStage] : null;
          return (
            <section className="card card--flush" key={stage}>
              <div className="card__header">
                <h2>{PHOTO_STAGES[stage]}</h2>
                {shown.length === 0 ? (
                  <Pill tone="neutral">Not taken yet</Pill>
                ) : (
                  <span className="muted">
                    {position ? `Report question ${position}. ` : ""}
                    {shown.length} {shown.length === 1 ? "photo" : "photos"}
                  </span>
                )}
              </div>
              <div className="card__body stack">
                {shown.length === 0 ? (
                  <p className="muted">
                    {position ? `Report question ${position}. ` : ""}
                    {detail}
                  </p>
                ) : (
                  <Grid min={170} gap={14}>
                    {shown.map((photo, index) => (
                      <div key={photo.id} className="stack gap-6">
                        <Photo
                          fileId={photo.fileId}
                          alt={
                            photo.caption ??
                            `${PHOTO_STAGES[stage]}, photo ${index + 1}`
                          }
                          width={220}
                          height={165}
                        />
                        <div>
                          <b>{photo.caption ?? `Photo ${index + 1}`}</b>
                          <span className="subline">
                            {dateTime(photo.takenAt, timeZone)}
                            {photo.takenBy ? `, ${photo.takenBy}` : ""}
                            {photo.source === "office"
                              ? ". Added from the office."
                              : ""}
                          </span>
                        </div>
                      </div>
                    ))}
                  </Grid>
                )}
                {damage && noteStage && (
                  <DamageCard
                    stage={noteStage}
                    note={damage}
                    photoNumbers={damage.photoIds
                      .map((id) => shown.findIndex((photo) => photo.id === id))
                      .filter((index) => index >= 0)
                      .map((index) => index + 1)}
                    timeZone={timeZone}
                  />
                )}
              </div>
            </section>
          );
        })}
      </div>
      <div className="stack split__side">
        <div className="card stack">
          <h2>Add photos from the office</h2>
          <PhotoDropZone jobId={jobId} />
        </div>
        <div className="card stack">
          <h2>How photos are kept</h2>
          <TimelineItem>
            Saved with the time, the place and the technician&apos;s name.
          </TimelineItem>
          <TimelineItem>
            Made smaller on the phone, so they upload on a weak signal.
          </TimelineItem>
          <TimelineItem>
            Locked when the report is signed. The office can add photos, not
            replace them.
          </TimelineItem>
          <TimelineItem>
            Printed in the customer&apos;s service report, which is released
            after payment.
          </TimelineItem>
          {photos.length > 0 && (
            <a
              className="btn btn--secondary"
              href={routes.photosZip(jobId)}
              download
            >
              Download all photos
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

function DamageCard({
  stage,
  note,
  photoNumbers,
  timeZone,
}: {
  stage: "before" | "after";
  note: DamageNote;
  photoNumbers: number[];
  timeZone: string;
}) {
  const when = stage === "before" ? "before work started" : "after cleaning";
  if (!note.damageSeen) {
    return (
      <p className="muted">
        No damage {when}. Recorded {dateTime(note.recordedAt, timeZone)}.
      </p>
    );
  }
  return (
    <div className="card stack gap-4 card--notice">
      <b>Damage noted {when}</b>
      <span>
        {note.description}
        {photoNumbers.length > 0 &&
          ` Shown in ${photoNumbers.length === 1 ? "photo" : "photos"} ${photoNumbers.join(", ")}.`}{" "}
        Recorded {dateTime(note.recordedAt, timeZone)}.
      </span>
    </div>
  );
}
