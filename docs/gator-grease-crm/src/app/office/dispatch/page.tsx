import type { Metadata } from "next";
import {
  Board,
  BoardHours,
  BoardLane,
  BoardLaneHeader,
  BookingBlock,
} from "@/components/office/DispatchBoard";
import {
  Avatar,
  Button,
  CheckRow,
  Grid,
  Pill,
  ProgressBar,
  Segmented,
  SegmentedOption,
} from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Dispatch board" };

/** Office 5. Dispatch board. Sample content from the design: replace with data. */
export default function DispatchPage() {
  return (
    <>
      <div className="spread">
        <div>
          <h1>Dispatch board</h1>
          <div className="row">
            <Button variant="secondary">Today</Button>
            <Button variant="quiet" aria-label="Previous day">
              Previous
            </Button>
            <b>Wednesday 23 December</b>
            <Button variant="quiet" aria-label="Next day">
              Next
            </Button>
          </div>
        </div>
        <Segmented label="Board view">
          <SegmentedOption active>Day</SegmentedOption>
          <SegmentedOption>3 days</SegmentedOption>
          <SegmentedOption>Week</SegmentedOption>
          <SegmentedOption>2 weeks</SegmentedOption>
          <SegmentedOption>Month</SegmentedOption>
          <SegmentedOption>Map</SegmentedOption>
        </Segmented>
      </div>
      <div className="card card--flush">
        <div className="table-scroll">
          <Board>
            <BoardHours />
            <BoardLane>
              <BoardLaneHeader>
                <div className="person">
                  <Avatar>LR</Avatar>
                  <div>
                    <b>Luis</b>
                    <span className="subline">Truck 1 · 1,000 gal</span>
                  </div>
                </div>
                <ProgressBar value={64} />
                <span className="subline">640 gal on board</span>
              </BoardLaneHeader>
              <BookingBlock
                start="8:00"
                minutes={90}
                href={routes.office.job(SAMPLE.jobId)}
              >
                <b>Bayside Grill</b>
                <span>8:00 to 9:30</span>
                <span>335 gal, done</span>
              </BookingBlock>
              <BookingBlock
                tone="blue"
                start="10:30"
                href={routes.office.job(SAMPLE.jobId)}
              >
                <b>Palm Diner</b>
                <span>10:30</span>
                <span>On site</span>
              </BookingBlock>
              <BookingBlock
                start="13:00"
                href={routes.office.job(SAMPLE.jobId)}
              >
                <b>Gulf Pizza</b>
                <span>1:00</span>
                <span>Est. 90 gal</span>
              </BookingBlock>
            </BoardLane>
            <BoardLane>
              <BoardLaneHeader>
                <div className="person">
                  <Avatar tone="blue">DP</Avatar>
                  <div>
                    <b>Drashya</b>
                    <span className="subline">Truck 2 · 600 gal</span>
                  </div>
                </div>
                <ProgressBar value={0} />
                <span className="subline">Empty after disposal</span>
              </BoardLaneHeader>
              <BookingBlock
                tone="neutral"
                start="8:30"
                minutes={90}
                href={routes.office.loads}
              >
                <b>Disposal run</b>
                <span>8:30 to 10:00</span>
                <span>Load L-0043</span>
              </BookingBlock>
              <BookingBlock
                start="11:00"
                minutes={90}
                href={routes.office.job(SAMPLE.jobId)}
              >
                <b>Coral Cafe</b>
                <span>11:00 to 12:30</span>
                <span>Est. 180 gal</span>
              </BookingBlock>
              <BookingBlock
                tone="amber"
                start="13:00"
                minutes={90}
                href={routes.office.job(SAMPLE.jobId)}
              >
                <b>Marina Cafe</b>
                <span>1:00 to 2:30</span>
                <span>12 days late</span>
              </BookingBlock>
              <BookingBlock tone="open" start="14:30">
                <b>Open slot</b>
                <span>2:30</span>
                <span>Tiki Hut?</span>
              </BookingBlock>
              <BookingBlock
                start="15:30"
                minutes={90}
                href={routes.office.job(SAMPLE.jobId)}
              >
                <b>Sunset Bakery</b>
                <span>3:30 to 5:00</span>
                <span>Est. 60 gal</span>
              </BookingBlock>
            </BoardLane>
            <BoardLane>
              <BoardLaneHeader>
                <div className="person">
                  <Avatar tone="dark">MC</Avatar>
                  <div>
                    <b>Mitul</b>
                    <span className="subline">No truck</span>
                  </div>
                </div>
                <ProgressBar value={0} />
                <span className="subline">Office and surveys</span>
              </BoardLaneHeader>
              <BookingBlock
                tone="neutral"
                start="14:00"
                href={routes.office.job(SAMPLE.jobId)}
              >
                <b>Site survey</b>
                <span>2:00</span>
                <span>New lead</span>
              </BookingBlock>
            </BoardLane>
          </Board>
        </div>
        <div className="card__footer card__footer--plain">
          <div className="row">
            <Pill tone="green">Scheduled</Pill>
            <Pill tone="blue">On site</Pill>
            <Pill tone="amber">Needs attention</Pill>
            <Pill tone="neutral">Not a customer visit</Pill>
          </div>
          <span className="muted">
            Drag a job to move it. Click it to change time, duration or
            technician, or to cancel.
          </span>
        </div>
      </div>
      <Grid min={280} align="start">
        <div className="card card--flush">
          <div className="card__header">
            <h2>Truck capacity today</h2>
          </div>
          <div className="list-row">
            <div style={{ flex: "1 1 150px" }}>
              <b>Truck 1: 826 of 1,000 gal planned</b>
              <span className="subline">
                640 on board, plus about 96 at Palm Diner and 90 at Gulf Pizza.
                Fits.
              </span>
            </div>
          </div>
          <div className="list-row">
            <div style={{ flex: "1 1 150px" }}>
              <b>Truck 2: 340 of 600 gal planned</b>
              <span className="subline">
                Room for the Tiki Hut emergency, about 100 gal.
              </span>
            </div>
          </div>
          <div className="list-row">
            <div style={{ flex: "1 1 150px" }}>
              <b>Next disposal run: Thu 24 Dec</b>
              <span className="subline">
                Truck 1, before it reaches 1,000 gal.
              </span>
            </div>
          </div>
        </div>
        <div className="card card--flush">
          <div className="card__header">
            <h2>To schedule</h2>
            <Pill tone="amber">3</Pill>
          </div>
          <div className="card__body gap-8">
            <BookingBlock tone="amber" href={routes.office.job(SAMPLE.jobId)}>
              Job 19, Tiki Hut<span>Emergency, $100 extra. Est. 100 gal.</span>
            </BookingBlock>
            <BookingBlock tone="blue" href={routes.office.job(SAMPLE.jobId)}>
              Job 18, Ocean Wok<span>Quote accepted. Prefers mornings.</span>
            </BookingBlock>
            <BookingBlock tone="blue" href={routes.office.contracts}>
              11 recurring visits due
              <span>Next 14 days. 4 are in Fort Myers.</span>
            </BookingBlock>
          </div>
        </div>
        <div className="card stack">
          <h2>Add booking: Job 19</h2>
          <Grid columns={2} gap={8}>
            <p>
              <span className="label">Who can do it</span>
              <br />
              Drashya, Truck 2
            </p>
            <p>
              <span className="label">Duration</span>
              <br />1 hour
            </p>
          </Grid>
          <p>
            <span className="label">Customer prefers</span>
            <br />
            As soon as possible
          </p>
          <span className="label">Suggested times</span>
          <CheckRow radio selected interactive>
            <span>
              <b>Earliest: today 2:30 PM</b>
              <br />
              <span className="muted">After Marina Cafe, 12 minutes away</span>
            </span>
          </CheckRow>
          <CheckRow checked={false} radio interactive>
            <span>
              <b>Next day: Thu 8:00 AM</b>
              <br />
              <span className="muted">First job for Luis</span>
            </span>
          </CheckRow>
          <div className="row">
            <Button>Save booking</Button>
            <Button variant="secondary">Send times to customer</Button>
          </div>
          <p className="muted">
            Drashya gets a text with the job when the booking is saved.
          </p>
        </div>
      </Grid>
    </>
  );
}
