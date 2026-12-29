import Link from "next/link";
import {
  Avatar,
  PageHead,
  Pill,
  Step,
  Tab,
  Tabs,
  type Tone,
} from "@/components/ui";
import { addressLine } from "@/lib/customers";
import {
  CATEGORIES,
  frequencyLabel,
  isOpen,
  JOB_STATUS,
  PREFERRED,
  STAGES,
  type JobRecord,
  type PriceItem,
  type Stage,
} from "@/lib/jobs";
import { deadlineOf, LOAD_STATUS, type LoadStatus } from "@/lib/loads";
import { routes } from "@/lib/routes";
import { initials, phoneLabel } from "@/lib/user";
import { date, dateTime as when, money, time } from "@/lib/format";
import { stateTone } from "@/lib/invoices";
import { HAND_BACK_REASONS } from "@/lib/scheduling";
import {
  REPORT_STATUS,
  type JobPhotos as JobPhotosView,
  type ReportView,
} from "@/lib/forms";
import { BookingActions } from "./BookingActions";
import { Diary, DiaryNote } from "./Diary";
import { JobActions, NextStepAction } from "./JobActions";
import { JobBilling } from "./JobBilling";
import { JobDocuments } from "./JobDocuments";
import { JobPhotos } from "./JobPhotos";
import { JobReport } from "./JobReport";
import { ProfitCard } from "./ProfitCard";

type JobCardProps = {
  record: JobRecord;
  prices: PriceItem[];
  timeZone: string;
  tab: string;
  /** What the report and photos tabs show, read only for that tab. */
  report?: ReportView;
  photos?: JobPhotosView;
};

const FIRST_STEP = {
  quote: "Quote",
  contract: "From contract",
  office: "Created",
};
const STEP_LABELS: Record<Exclude<Stage, "created">, string> = {
  work_order: "Work order",
  scheduled: "Scheduled",
  in_progress: "In progress",
  completed: "Completed",
  invoiced: "Invoiced",
  paid: "Paid",
  report_sent: "Report sent",
};

/** What the office should do now, in one line with the reason under it. */
function nextStep(record: JobRecord, timeZone: string) {
  const { job, quote, customer, booking, handBack, queue } = record;
  const who = customer.billingName ?? customer.name;
  const dateTime = when;
  const live =
    booking &&
    (booking.status === "scheduled" ||
      booking.status === "on_my_way" ||
      booking.status === "on_site");
  if (job.status === "work_order" && handBack && !live) {
    return {
      title: `${handBack.technician} handed this job back.`,
      detail: `${HAND_BACK_REASONS[handBack.reason]}${handBack.note ? `: “${handBack.note}”` : ""}. Told ${dateTime(handBack.at, timeZone)}. It needs another time or another technician.`,
    };
  }
  if (job.status === "work_order" && live) {
    return {
      title: `Booked for ${dateTime(booking.startsAt, timeZone)} with ${booking.technician}.`,
      detail: `${booking.truck ? `${booking.truck}. ` : ""}${
        booking.status === "on_my_way"
          ? `On the way, arrives about ${booking.arrivesAt ? dateTime(booking.arrivesAt, timeZone).split(", ")[1] : "soon"}.`
          : "The customer gets a reminder the day before."
      }`,
    };
  }
  if (job.status === "work_order" && queue) {
    return {
      title: `In the queue "${queue.name}".`,
      detail: job.holdUntil
        ? `Held until ${date(job.holdUntil)}. Then it shows under To schedule again.`
        : "It waits under To schedule on the dispatch board.",
    };
  }
  switch (job.status) {
    case "quote":
      return {
        title: `Waiting for ${who} to accept the quote.`,
        detail: quote
          ? `Sent ${dateTime(quote.sentAt, timeZone)}. The job becomes a work order by itself when it is accepted.`
          : "",
      };
    case "work_order":
      return {
        title: "This job needs a time.",
        detail: quote?.acceptedAt
          ? `${quote.acceptedName} accepted the quote ${dateTime(quote.acceptedAt, timeZone)}.${job.preferredTime ? ` Best time: ${PREFERRED[job.preferredTime].toLowerCase()}.` : ""}`
          : "It waits under To schedule on the dispatch board.",
      };
    case "in_progress":
      return {
        title: `${
          booking
            ? `${booking.technician} is on site${booking.startedAt ? ` since ${dateTime(booking.startedAt, timeZone).split(", ")[1]}` : ""}.`
            : "The technician is on site."
        }${record.report ? ` Service report: ${record.report.answered} of ${record.report.total} answered.` : ""}`,
        detail:
          "The invoice goes to the customer by itself when the job is completed.",
      };
    case "completed":
      return invoiceStep(record, timeZone);
    default:
      return null;
  }
}

/** After the visit: where the money and the report stand. */
function invoiceStep(
  { invoice, report, customer, booking }: JobRecord,
  timeZone: string,
) {
  const who = customer.billingName ?? customer.name;
  if (!invoice) {
    return {
      title: "This job is on no invoice.",
      detail: "Put it on one from New invoice on the Invoices page.",
    };
  }
  switch (invoice.state) {
    case "draft":
      return invoice.heldUntil
        ? {
            title: `${booking?.technician ?? "The technician"} is taking the payment on site.`,
            detail: `Without a payment, invoice ${invoice.label} goes to the customer by itself at ${time(invoice.heldUntil, timeZone)}.`,
          }
        : {
            title: `Invoice ${invoice.label} is a draft.`,
            detail: "Check it and send it from the invoice.",
          };
    case "paid":
      return report?.status === "sent"
        ? {
            title: `Paid in full. ${invoice.stateText}.`,
            detail: "The service report went to the customer.",
          }
        : {
            title: `Paid in full. ${invoice.stateText}.`,
            detail:
              "The service report is not released yet. Send it from the invoice.",
          };
    case "void":
      return null;
    default:
      if (invoice.onItsWay) {
        return {
          title: `The payment of invoice ${invoice.label} is on its way.`,
          detail:
            "From a bank account it can take up to 4 business days. The service report goes out when it has arrived.",
        };
      }
      return {
        title: `Waiting for ${who} to pay invoice ${invoice.label}.`,
        detail: `${invoice.stateText}. ${money(invoice.balanceCents)} open. The service report goes out when it is paid in full.`,
      };
  }
}

/** Office 4. Job card. */
export function JobCard({
  record,
  prices,
  timeZone,
  tab,
  report,
  photos,
}: JobCardProps) {
  const { job, customer, location, diary, stage } = record;
  const progress = record.report;
  const photoCount = progress
    ? Object.values(progress.photos).reduce((sum, count) => sum + count, 0)
    : 0;
  const status = JOB_STATUS[job.status];
  const next = nextStep(record, timeZone);
  const files = diary.filter((entry) => entry.fileId);
  const reached = stage ? STAGES.indexOf(stage) : -1;
  return (
    <>
      <PageHead
        trail={[{ label: "Jobs", href: routes.jobs }]}
        title={
          <span className="row">
            {location.name}, {job.description}
            <Pill tone={status.tone}>{status.label}</Pill>
            {job.category !== "standard" && (
              <Pill tone="red">{CATEGORIES[job.category]}</Pill>
            )}
          </span>
        }
        detail={
          <>
            Job {job.number},{" "}
            <Link href={routes.customer(customer.id)}>{customer.name}</Link>.{" "}
            {addressLine(location)}. {frequencyLabel(job.frequency)}.
            {record.contract && (
              <>
                {" "}
                <Link href={routes.contract(record.contract.id)}>
                  Contract, {record.contract.frequencyLabel.toLowerCase()}
                </Link>
                .
              </>
            )}
          </>
        }
      >
        <JobActions record={record} />
      </PageHead>
      {next ? (
        <div className="next-step">
          <div>
            <b className="text-md">{next.title}</b>
            <br />
            <span className="muted">{next.detail}</span>
          </div>
          <NextStepAction record={record} />
          <BookingActions record={record} />
        </div>
      ) : (
        job.closedReason && (
          <div className="next-step">
            <div>
              <b className="text-md">
                {job.status === "cancelled"
                  ? "This job was cancelled."
                  : "This visit did not work out."}
              </b>
              <br />
              <span className="muted">{job.closedReason}</span>
            </div>
          </div>
        )
      )}
      {stage && (
        <div className="row" role="list" aria-label="Progress of the job">
          {STAGES.map((name, index) => (
            <Step
              key={name}
              state={
                index < reached
                  ? "done"
                  : index === reached
                    ? "current"
                    : "todo"
              }
            >
              {name === "created" ? FIRST_STEP[job.source] : STEP_LABELS[name]}
            </Step>
          ))}
        </div>
      )}
      <Tabs label="Job sections">
        <Tab href={routes.job(job.id)} active={tab === "overview"}>
          Overview
        </Tab>
        <Tab href={routes.jobTab(job.id, "billing")} active={tab === "billing"}>
          Billing
        </Tab>
        <Tab
          href={routes.jobTab(job.id, "report")}
          active={tab === "report"}
          count={
            progress
              ? progress.status === "in_progress"
                ? `${progress.answered} of ${progress.total}`
                : "Signed"
              : undefined
          }
        >
          Service report
        </Tab>
        <Tab
          href={routes.jobTab(job.id, "photos")}
          active={tab === "photos"}
          count={photoCount}
        >
          Photos
        </Tab>
        <Tab
          href={routes.jobTab(job.id, "diary")}
          active={tab === "diary"}
          count={diary.length}
        >
          Diary
        </Tab>
        <Tab
          href={routes.jobTab(job.id, "documents")}
          active={tab === "documents"}
          count={files.length}
        >
          Documents
        </Tab>
      </Tabs>
      {tab === "billing" ? (
        <div className="split">
          <div className="stack split__main">
            <JobBilling record={record} prices={prices} />
          </div>
          <div className="stack split__side">
            <ProfitCard profit={record.profit} />
          </div>
        </div>
      ) : tab === "diary" ? (
        <div className="card stack form-card">
          <DiaryNote jobId={job.id} />
          <Diary entries={diary} timeZone={timeZone} />
        </div>
      ) : tab === "documents" ? (
        <JobDocuments jobId={job.id} files={files} timeZone={timeZone} />
      ) : tab === "report" && report ? (
        <JobReport jobId={job.id} view={report} />
      ) : tab === "photos" && photos ? (
        <JobPhotos jobId={job.id} view={photos} />
      ) : (
        <Overview record={record} prices={prices} timeZone={timeZone} />
      )}
    </>
  );
}

function Overview({ record, prices, timeZone }: Omit<JobCardProps, "tab">) {
  const { job, customer, location, template } = record;
  return (
    <div className="split">
      <div className="stack split__main">
        <div className="card card--flush">
          <div className="card__header">
            <h2>What this job must produce</h2>
            <span className="muted">Template: {template.name}</span>
          </div>
          {outputsOf(record).map(({ title, detail, state, tone, href }) => (
            <div className="list-row list-row--compact" key={title}>
              <div style={{ flex: "1 1 170px" }}>
                {href ? (
                  <Link href={href}>
                    <b>{title}</b>
                  </Link>
                ) : (
                  <b>{title}</b>
                )}
                <span className="subline">{detail}</span>
              </div>
              <Pill tone={tone}>{state}</Pill>
            </div>
          ))}
        </div>
        <JobBilling record={record} prices={prices} />
        <div className="card stack">
          <h2>Instructions for the technician</h2>
          <p className="pre-line">{job.instructions ?? "None."}</p>
          {location.accessNotes && (
            <p className="muted pre-line">{location.accessNotes}</p>
          )}
        </div>
      </div>
      <div className="stack split__side">
        <div className="card stack">
          <h2>Site contact</h2>
          {location.contactName ? (
            <div className="row">
              <Avatar tone="amber">{initials(location.contactName)}</Avatar>
              <div style={{ flex: "1 1 120px" }}>
                <b>{location.contactName}</b>
                <span className="subline">
                  {[
                    location.contactRole,
                    location.contactPhone && phoneLabel(location.contactPhone),
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              </div>
            </div>
          ) : (
            <p className="muted">
              Not set.{" "}
              <Link href={routes.location(location.id)}>Add a contact</Link>
            </p>
          )}
          <p className="muted">
            Billing goes to {customer.billingName ?? customer.name} at{" "}
            <Link href={routes.customer(customer.id)}>{customer.name}</Link>.
          </p>
        </div>
        <ProfitCard profit={record.profit} />
        <div className="card stack">
          <h2>Latest in the diary</h2>
          <Diary entries={record.diary.slice(0, 5)} timeZone={timeZone} />
          <DiaryNote jobId={job.id} />
        </div>
      </div>
    </div>
  );
}

type Output = {
  title: string;
  detail: string;
  state: string;
  tone: Tone;
  href?: string;
};

/** The manifest's deadline, as the state of its row. */
function manifestState(manifest: NonNullable<JobRecord["manifest"]>): {
  state: string;
  tone: Tone;
} {
  const { label, tone } = deadlineOf({ ...manifest, sentAt: null });
  return { state: label, tone };
}

function outputsOf({
  job,
  template,
  report,
  load,
  manifest,
  invoice,
}: JobRecord): Output[] {
  const waiting = isOpen(job.status)
    ? { state: "Waiting", tone: "neutral" as const }
    : { state: "Not made", tone: "neutral" as const };
  const reportState: Pick<Output, "state" | "tone"> = report
    ? report.status === "in_progress"
      ? { state: `${report.answered} of ${report.total}`, tone: "blue" }
      : {
          state: REPORT_STATUS[report.status].label,
          tone: REPORT_STATUS[report.status].tone,
        }
    : waiting;
  return [
    {
      title: "Service report",
      detail: report?.lockedAt
        ? `Signed with ${report.totalGallons ?? 0} gallons removed${report.result ? `. ${report.result}` : ""}`
        : "Checklist, measurements, photos and signatures",
      ...reportState,
    },
    ...(load
      ? [
          {
            title: `Truck load ${load.label}`,
            detail: `${load.gallons} gallons on the load`,
            state: LOAD_STATUS[load.status as LoadStatus]?.label ?? load.status,
            tone: LOAD_STATUS[load.status as LoadStatus]?.tone ?? "neutral",
            href: routes.load(load.id),
          },
        ]
      : template.createsManifest
        ? [
            {
              title: "Truck load",
              detail:
                "Gallons are added to the truck when the report is signed",
              ...waiting,
            },
          ]
        : []),
    ...(manifest
      ? [
          {
            title: `Grease waste manifest ${manifest.label}`,
            detail:
              manifest.status === "waiting_for_disposal"
                ? "Part C fills in when the truck is emptied"
                : manifest.status === "sent"
                  ? "Sent to the restaurant, the county and the city"
                  : "Signed: send it to the restaurant, the county and the city",
            ...manifestState(manifest),
            href: routes.manifest(manifest.id),
          },
        ]
      : template.createsManifest
        ? [
            {
              title: "Grease waste manifest",
              detail: "Signed copy stays with the restaurant on the day",
              ...waiting,
            },
          ]
        : []),
    invoice
      ? {
          title: `Invoice ${invoice.label}`,
          detail:
            invoice.state === "draft"
              ? invoice.heldUntil
                ? "Waiting for the payment on site"
                : isOpen(job.status)
                  ? "Draft: it follows the price of this job"
                  : "Draft: check it and send it"
              : invoice.state === "paid"
                ? `${money(invoice.totalCents)} paid`
                : `${money(invoice.balanceCents)} open${invoice.dueOn ? `, due ${date(invoice.dueOn)}` : ""}`,
          state: invoice.stateText,
          tone: stateTone(invoice),
          href: routes.invoice(invoice.id),
        }
      : {
          title: "Invoice",
          detail:
            job.source === "contract"
              ? "Built from the contract price when the visit starts"
              : "Built from the price lines when the visit starts",
          ...waiting,
        },
    {
      title: "Report to customer",
      detail:
        report?.status === "sent"
          ? "Emailed when the invoice was paid in full"
          : "Emailed by itself when the invoice is paid in full",
      ...(report?.status === "sent"
        ? { state: "Sent", tone: "green" as const }
        : report?.status === "held"
          ? { state: "Held until paid", tone: "amber" as const }
          : waiting),
    },
  ];
}
