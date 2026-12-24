import type { Metadata } from "next";
import { Suspense } from "react";
import { AddBooking } from "@/components/dispatch/AddBooking";
import { AddOther } from "@/components/dispatch/AddOther";
import {
  AgendaView,
  DayBoard,
  MonthView,
} from "@/components/dispatch/BoardViews";
import { MapView } from "@/components/dispatch/MapView";
import {
  HandedBackCard,
  ToScheduleCard,
  TruckCapacity,
} from "@/components/dispatch/SideCards";
import {
  Button,
  PageHead,
  PageSkeleton,
  Pill,
  Segmented,
  SegmentedOption,
} from "@/components/ui";
import { apiGet, getCurrentUser } from "@/lib/api";
import type { MonthLoad } from "@/lib/contracts";
import { date, localDay } from "@/lib/format";
import type { JobRecord } from "@/lib/jobs";
import { one } from "@/lib/query";
import { routes } from "@/lib/routes";
import {
  addDays,
  addMonths,
  BOARD_VIEWS,
  isBoardView,
  startOfMonth,
  startOfWeek,
  type Board,
  type BoardView,
  type Queue,
} from "@/lib/scheduling";

export const metadata: Metadata = { title: "Dispatch" };

/** The days a view shows around the chosen day. */
function rangeOf(view: BoardView, day: string) {
  switch (view) {
    case "week":
    case "2weeks": {
      const from = startOfWeek(day);
      return { from, to: addDays(from, BOARD_VIEWS[view].days) };
    }
    case "month": {
      const from = startOfMonth(day);
      return { from, to: addMonths(from, 1) };
    }
    default:
      return { from: day, to: addDays(day, BOARD_VIEWS[view].days) };
  }
}

/** The day the Previous and Next buttons go to. */
const step = (view: BoardView, day: string, direction: 1 | -1) =>
  view === "month"
    ? addMonths(startOfMonth(day), direction)
    : addDays(day, direction * (BOARD_VIEWS[view].days || 1));

function titleOf(view: BoardView, from: string, to: string) {
  if (view === "month") return date(from, { day: undefined, month: "long" });
  if (BOARD_VIEWS[view].days === 1) return date(from, { weekday: "long" });
  return `${date(from, { year: undefined })} to ${date(addDays(to, -1))}`;
}

/** Office 4. Dispatch board. */
export default function DispatchPage(props: PageProps<"/dispatch">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Dispatch {...props} />
    </Suspense>
  );
}

async function Dispatch({ searchParams }: PageProps<"/dispatch">) {
  const search = await searchParams;
  const user = await getCurrentUser();
  const today = localDay(new Date(), user.company.timeZone);
  const chosenView = one(search.view);
  const view: BoardView = isBoardView(chosenView) ? chosenView : "day";
  const chosenDay = one(search.day);
  const day =
    chosenDay && /^\d{4}-\d{2}-\d{2}$/.test(chosenDay) ? chosenDay : today;
  const jobId = one(search.job);
  const { from, to } = rangeOf(view, day);

  const [board, load, booking, { queues }] = await Promise.all([
    apiGet<Board>(`/dispatch?from=${from}&to=${to}`),
    view === "month"
      ? apiGet<MonthLoad>(`/contracts/month-load?month=${from.slice(0, 7)}`)
      : null,
    jobId ? apiGet<JobRecord>(`/jobs/${encodeURIComponent(jobId)}`) : null,
    apiGet<{ queues: Queue[] }>("/queues"),
  ]);
  const due = Object.fromEntries(
    (load?.days ?? []).map((item) => [item.date, item.count]),
  );
  const at = (target: string) => routes.dispatchAt(target, view, jobId);

  return (
    <>
      <PageHead
        title="Dispatch"
        detail="Who goes where, and when. Jobs without a time wait on the right."
      >
        <AddOther board={board} day={day} />
      </PageHead>
      <div className="spread">
        <Segmented label="Board view">
          {(Object.keys(BOARD_VIEWS) as BoardView[]).map((name) => (
            <SegmentedOption
              key={name}
              href={routes.dispatchAt(day, name, jobId)}
              active={view === name}
            >
              {BOARD_VIEWS[name].label}
            </SegmentedOption>
          ))}
        </Segmented>
        <div className="row">
          <Button variant="secondary" href={at(today)}>
            Today
          </Button>
          <Button variant="secondary" href={at(step(view, day, -1))}>
            Previous
          </Button>
          <Button variant="secondary" href={at(step(view, day, 1))}>
            Next
          </Button>
        </div>
      </div>
      <div className="split">
        <div className="stack split__main">
          <div className="card card--flush">
            <div className="card__header">
              <h2>{titleOf(view, from, to)}</h2>
              {from <= today && today < to && <Pill tone="blue">Today</Pill>}
            </div>
            {view === "map" ? (
              <div className="card__body">
                <MapView board={board} />
              </div>
            ) : view === "month" ? (
              <div className="card__body">
                <MonthView board={board} month={from.slice(0, 7)} due={due} />
              </div>
            ) : view === "day" ? (
              <DayBoard board={board} />
            ) : (
              <AgendaView board={board} />
            )}
            <div className="card__footer">
              <div className="row">
                <Pill tone="green">Scheduled</Pill>
                <Pill tone="blue">On the way or on site</Pill>
                <Pill tone="amber">Handed back</Pill>
                <Pill tone="neutral">Disposal run or survey</Pill>
              </div>
              <span className="muted">Click a booking to change it.</span>
            </div>
          </div>
        </div>
        <div className="stack split__side">
          {booking && (
            <AddBooking record={booking} board={board} queues={queues} />
          )}
          <TruckCapacity board={board} />
          <ToScheduleCard board={board} day={day} view={view} />
          <HandedBackCard board={board} />
        </div>
      </div>
    </>
  );
}
