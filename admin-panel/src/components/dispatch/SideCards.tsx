import Link from "next/link";
import { BookingBlock } from "@/components/office/DispatchBoard";
import { EmptyState, Pill, ProgressBar } from "@/components/ui";
import { date, dateTime, localDay, number, plural } from "@/lib/format";
import { CATEGORIES, durationLabel, PREFERRED } from "@/lib/jobs";
import { routes } from "@/lib/routes";
import {
  HAND_BACK_REASONS,
  type Board,
  type BoardView,
} from "@/lib/scheduling";

/** How full each truck is, with today's planned visits added. */
export function TruckCapacity({ board }: { board: Board }) {
  return (
    <div className="card stack">
      <h2>Truck capacity</h2>
      {board.trucks.length === 0 ? (
        <p className="muted">
          No trucks yet.{" "}
          <Link href={routes.settingsTab("trucks")}>Add one in Settings</Link>.
        </p>
      ) : (
        board.trucks.map((truck) => {
          const used = truck.onBoardGallons + truck.plannedGallons;
          return (
            <div className="stack gap-4" key={truck.id}>
              <div className="spread">
                <b>{truck.name}</b>
                <span className="muted">
                  {truck.defaultDriver ?? "No driver"}
                </span>
              </div>
              <ProgressBar
                value={(used / truck.capacityGallons) * 100}
                label={`${truck.name}: ${number(used)} of ${number(truck.capacityGallons)} gallons`}
              />
              <span className="muted">
                {number(truck.onBoardGallons)} gal on board,{" "}
                {number(truck.plannedGallons)} planned today, of{" "}
                {number(truck.capacityGallons)}.
                {used > truck.capacityGallons &&
                  " Plan a disposal run before these visits."}
              </span>
            </div>
          );
        })
      )}
    </div>
  );
}

/** Work orders without a time. Each opens "Add booking". */
export function ToScheduleCard({
  board,
  day,
  view,
}: {
  board: Board;
  day: string;
  view: BoardView;
}) {
  const waiting = board.toSchedule.filter(
    (job) => !job.holdUntil || job.holdUntil <= board.today,
  );
  const held = board.toSchedule.filter(
    (job) => job.holdUntil && job.holdUntil > board.today,
  );
  return (
    <div className="card card--flush">
      <div className="card__header">
        <h2>To schedule</h2>
        <span className="muted">{plural(board.toSchedule.length, "job")}</span>
      </div>
      <div className="card__body">
        {board.toSchedule.length === 0 && (
          <EmptyState title="Nothing waits">
            Every work order has a time.
          </EmptyState>
        )}
        {waiting.map((job) => (
          <BookingBlock
            key={job.id}
            tone={
              job.category === "emergency" || job.source === "quote"
                ? "amber"
                : "open"
            }
            href={routes.dispatchAt(day, view, job.id)}
            aria-label={`Book job ${job.number}, ${job.location}`}
          >
            <b>{job.location}</b>
            <span>
              Job {job.number}, {job.description}
            </span>
            <span>
              {job.category !== "standard" && `${CATEGORIES[job.category]}. `}
              {durationLabel(job.durationMinutes)}, est.{" "}
              {number(job.estimatedGallons)} gal
              {job.preferredTime && job.preferredTime !== "any"
                ? `, ${PREFERRED[job.preferredTime].toLowerCase()}`
                : ""}
              {job.queue && `. ${job.queue}`}
            </span>
          </BookingBlock>
        ))}
        {held.length > 0 && (
          <>
            <span className="label">Held for later</span>
            {held.map((job) => (
              <BookingBlock
                key={job.id}
                tone="neutral"
                href={routes.dispatchAt(day, view, job.id)}
                aria-label={`Job ${job.number}, ${job.location}, held`}
              >
                <b>{job.location}</b>
                <span>
                  Job {job.number}, {job.description}
                </span>
                <span>
                  {job.queue ?? "Held"} until{" "}
                  {date(job.holdUntil ?? board.today, { year: undefined })}
                </span>
              </BookingBlock>
            ))}
          </>
        )}
      </div>
      <div className="card__footer">
        <span className="muted">
          {board.dueContracts === 0
            ? "No contract visits are due in the next two weeks."
            : `${plural(board.dueContracts, "contract visit")} due in the next two weeks.`}
        </span>
        <Link href={routes.contracts}>Contracts</Link>
      </div>
    </div>
  );
}

/** Jobs a technician gave back, waiting for the office. */
export function HandedBackCard({ board }: { board: Board }) {
  if (board.handedBack.length === 0) return null;
  return (
    <div className="card card--flush">
      <div className="card__header">
        <h2>Handed back</h2>
        <Pill tone="amber">{board.handedBack.length}</Pill>
      </div>
      {board.handedBack.map((item) => (
        <div className="list-row" key={item.id}>
          <div style={{ flex: "1 1 160px" }}>
            <b>
              {item.location}, job {item.number}
            </b>
            <span className="subline">
              {item.technician}, {HAND_BACK_REASONS[item.reason].toLowerCase()}.
              Was {dateTime(item.startsAt, board.timeZone)}.
            </span>
            {item.note && <span className="subline">“{item.note}”</span>}
          </div>
          <Link href={routes.handedBack(item.jobId)}>Decide</Link>
        </div>
      ))}
      <div className="card__footer">
        <span className="muted">
          Told at{" "}
          {board.handedBack
            .map((item) =>
              localDay(item.at, board.timeZone) === board.today
                ? dateTime(item.at, board.timeZone).split(", ")[1]
                : dateTime(item.at, board.timeZone),
            )
            .join(", ")}
          .
        </span>
      </div>
    </div>
  );
}
