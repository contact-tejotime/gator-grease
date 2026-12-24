import type { Metadata } from "next";
import Link from "next/link";
import {
  Avatar,
  Button,
  Grid,
  Pill,
  ProgressBar,
  Segmented,
  SegmentedOption,
} from "@/components/ui";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Dashboard" };

/** Office 1. Dashboard. Sample content from the design: replace with data. */
export default function DashboardPage() {
  return (
    <>
      <div className="spread">
        <div>
          <p className="muted">Wednesday 23 December 2026</p>
          <h1>Good morning, Mitul</h1>
        </div>
        <Segmented label="Period">
          <SegmentedOption active>Today</SegmentedOption>
          <SegmentedOption>This week</SegmentedOption>
          <SegmentedOption>This month</SegmentedOption>
        </Segmented>
      </div>
      <Grid min={160}>
        <div className="card stat">
          <span className="label">Jobs today</span>
          <b>6</b>
          <small>1 done, 1 on site, 4 to go</small>
        </div>
        <div className="card stat">
          <span className="label">Unpaid invoices</span>
          <b>$2,850</b>
          <small>$320 is overdue</small>
        </div>
        <div className="card stat">
          <span className="label">Revenue this month</span>
          <b>$28,500</b>
          <small>91 jobs, $313 average</small>
        </div>
        <div className="card stat">
          <span className="label">Gallons this month</span>
          <b>13,400</b>
          <small>640 on the trucks now</small>
        </div>
        <div className="card stat">
          <span className="label">Recurring value</span>
          <b>$109,000</b>
          <small>per year, 41 contracts</small>
        </div>
      </Grid>
      <Grid min={400}>
        <div className="card card--flush">
          <div className="card__header">
            <h2>Needs you today</h2>
            <Pill tone="amber">6 items</Pill>
          </div>
          <div className="list-row list-row--nowrap">
            <div className="grow">
              <b>Sunrise Cafe has not paid INV-0114</b>
              <span className="subline">
                $320.00, due on the day, 2 days overdue. Report is held.
              </span>
            </div>
            <Button href={routes.office.invoices} variant="secondary">
              Send reminder
            </Button>
          </div>
          <div className="list-row list-row--nowrap">
            <div className="grow">
              <b>5 manifests to send to the county</b>
              <span className="subline">
                The nearest deadline is in 9 days.
              </span>
            </div>
            <Button href={routes.office.loads} variant="secondary">
              Review and send
            </Button>
          </div>
          <div className="list-row list-row--nowrap">
            <div className="grow">
              <b>3 jobs are waiting for a time</b>
              <span className="subline">
                Tiki Hut emergency, Ocean Wok, and 11 recurring visits due.
              </span>
            </div>
            <Button href={routes.office.dispatch} variant="secondary">
              Book now
            </Button>
          </div>
          <div className="list-row list-row--nowrap">
            <div className="grow">
              <b>Load L-0041 is 40 gallons short</b>
              <span className="subline">
                980 collected, 940 received at the facility.
              </span>
            </div>
            <Button href={routes.office.loads} variant="secondary">
              Add a note
            </Button>
          </div>
          <div className="list-row list-row--nowrap">
            <div className="grow">
              <b>2 paid jobs have no report sent</b>
              <span className="subline">
                Payment arrived by check and was recorded late.
              </span>
            </div>
            <Button href={routes.office.invoices} variant="secondary">
              Release reports
            </Button>
          </div>
          <div className="list-row list-row--nowrap">
            <div className="grow">
              <b>4 contracts renew next month</b>
              <span className="subline">Worth $9,480 a year together.</span>
            </div>
            <Button href={routes.office.contracts} variant="secondary">
              Open contracts
            </Button>
          </div>
        </div>
        <div className="stack">
          <div className="card card--flush">
            <div className="card__header">
              <h2>On the road now</h2>
              <Link href={routes.office.dispatch}>Open dispatch board</Link>
            </div>
            <div className="card__body">
              <div className="row">
                <Avatar>LR</Avatar>
                <div style={{ flex: "1 1 150px" }}>
                  <b>Luis, Truck 1</b>
                  <span className="subline">
                    On site at Palm Diner since 10:34 AM
                  </span>
                </div>
                <Pill tone="blue">In progress</Pill>
              </div>
              <ProgressBar value={64} />
              <span className="muted">
                640 of 1,000 gallons on board. Room for 360 more.
              </span>
              <div className="row rule-top rule-top--soft">
                <Avatar tone="blue">DP</Avatar>
                <div style={{ flex: "1 1 150px" }}>
                  <b>Drashya, Truck 2</b>
                  <span className="subline">Next: Coral Cafe at 11:00 AM</span>
                </div>
                <Pill tone="neutral">Driving</Pill>
              </div>
              <ProgressBar value={0} />
              <span className="muted">
                Emptied at the facility this morning. 600 gallons free.
              </span>
            </div>
          </div>
          <div className="card card--flush">
            <div className="card__header">
              <h2>Who owes you</h2>
              <Link href={routes.office.invoices}>All invoices</Link>
            </div>
            <div className="list-row">
              <span>Sunrise Cafe, INV-0114</span>
              <Pill tone="red">2 days overdue</Pill>
              <b>$320.00</b>
            </div>
            <div className="list-row">
              <span>Coastal Kitchens, INV-0116</span>
              <Pill tone="neutral">Due in 7 days</Pill>
              <b>$395.00</b>
            </div>
            <div className="list-row">
              <span className="muted">7 more invoices not yet due</span>
              <b>$2,135.00</b>
            </div>
          </div>
        </div>
      </Grid>
      <div className="card stack">
        <div className="spread">
          <h2>This week</h2>
          <Link href={routes.office.dispatch}>Plan the week</Link>
        </div>
        <Grid min={130}>
          <div className="stack day-tile">
            <span className="label">Mon 21</span>
            <b>4 jobs</b>
            <ProgressBar value={35} />
            <span className="subline">560 gal collected</span>
            <span className="subline">All done</span>
          </div>
          <div className="stack day-tile">
            <span className="label">Tue 22</span>
            <b>3 jobs</b>
            <ProgressBar value={22} />
            <span className="subline">345 gal collected</span>
            <span className="subline">All done</span>
          </div>
          <div className="stack day-tile is-today">
            <span className="label">Wed 23, today</span>
            <b>6 jobs</b>
            <ProgressBar value={54} />
            <span className="subline">861 gal planned</span>
            <span className="subline">1 emergency to book</span>
          </div>
          <div className="stack day-tile">
            <span className="label">Thu 24</span>
            <b>4 jobs</b>
            <ProgressBar value={39} />
            <span className="subline">620 gal planned</span>
            <span className="subline">Disposal run, Truck 1</span>
          </div>
          <div className="stack day-tile">
            <span className="label">Fri 25</span>
            <b>Closed</b>
            <ProgressBar value={0} />
            <span className="subline">Holiday</span>
            <span className="subline">No visits booked</span>
          </div>
          <div className="stack day-tile">
            <span className="label">Sat 26</span>
            <b>3 jobs</b>
            <ProgressBar value={26} />
            <span className="subline">410 gal planned</span>
            <span className="subline">Room for 5 more</span>
          </div>
        </Grid>
        <span className="muted">
          The bar shows gallons against one full load of both trucks, 1,600
          gallons.
        </span>
      </div>
    </>
  );
}
