import type { Tone } from "@/components/ui";
import { date, dateTime, money, number, plural, time } from "./format";
import type { PaymentState } from "./invoices";
import { routes } from "./routes";

/* Office 1, the dashboard: what the API sends and how it reads. */

export const PERIODS = ["today", "week", "month"] as const;
export type Period = (typeof PERIODS)[number];

export const PERIOD_LABEL: Record<Period, string> = {
  today: "Today",
  week: "This week",
  month: "This month",
};

/** "Revenue today", "Revenue this week". */
export const PERIOD_WORDS: Record<Period, string> = {
  today: "today",
  week: "this week",
  month: "this month",
};

export type RoadState =
  | "on_site"
  | "on_the_way"
  | "between_visits"
  | "not_started"
  | "done"
  | "no_visits";

export type Dashboard = {
  today: string;
  timeZone: string;
  period: Period;
  range: { from: string; to: string };
  /** The days the revenue and gallons cover: the month on Today. */
  totalsPeriod: Period;
  totalsRange: { from: string; to: string };
  jobs: {
    total: number;
    done: number;
    onSite: number;
    onTheWay: number;
    toGo: number;
  };
  unpaid: {
    cents: number;
    count: number;
    overdueCents: number;
    overdueCount: number;
  };
  revenue: { cents: number; jobs: number; averageCents: number | null };
  gallons: { gallons: number; jobs: number; onTrucks: number };
  recurring: { yearlyCents: number; contracts: number };
  road: {
    truckId: string;
    truck: string;
    capacityGallons: number;
    onBoardGallons: number;
    technician: { id: string; name: string; initials: string } | null;
    state: RoadState;
    place: string | null;
    at: string | null;
    done: number;
    left: number;
  }[];
  owed: {
    invoices: {
      id: string;
      label: string;
      customer: string;
      place: string | null;
      state: PaymentState;
      stateText: string;
      onItsWay: boolean;
      balanceCents: number;
    }[];
    more: { count: number; cents: number; overdueCount: number };
  };
  week: {
    date: string;
    when: "past" | "today" | "future";
    closedReason: string | null;
    visits: number;
    done: number;
    toGo: number;
    collectedGallons: number;
    plannedGallons: number;
    disposalRuns: (string | null)[];
    emergenciesToBook: number;
  }[];
  fullLoadGallons: number;
};

export type NeedsYouItem =
  | {
      kind: "online_payment_problem";
      count: number;
      /** The oldest one. */
      payment: {
        invoiceId: string;
        label: string;
        customer: string;
        problem: string;
      };
    }
  | {
      kind: "invoice_overdue";
      count: number;
      cents: number;
      invoice: {
        id: string;
        label: string;
        customer: string;
        balanceCents: number;
        issuedOn: string | null;
        dueOn: string | null;
        daysOverdue: number;
        reportsHeld: number;
      };
    }
  | {
      kind: "manifests_to_send";
      count: number;
      dueOn: string | null;
      daysLeft: number | null;
    }
  | {
      kind: "jobs_to_book";
      count: number;
      emergencies: number;
      handedBack: number;
      dueContracts: number;
      first: { number: number; place: string; emergency: boolean }[];
    }
  | {
      kind: "load_difference";
      count: number;
      load: {
        id: string;
        label: string;
        truck: string;
        collectedGallons: number;
        receivedGallons: number;
        gapGallons: number;
      };
    }
  | {
      kind: "reports_held";
      count: number;
      invoices: number;
      invoice: { id: string; label: string; customer: string };
    }
  | {
      kind: "contracts_renewing";
      count: number;
      yearlyCents: number;
      renewsOn: string;
    }
  | {
      kind: "quotes_waiting";
      count: number;
      cents: number;
      oldest: { jobId: string; number: number; place: string; sentAt: string };
    };

export type NeedsYou = {
  today: string;
  timeZone: string;
  items: NeedsYouItem[];
};

/** What the button of a line does: open a page, or release a report first. */
export type NeedAction =
  | { label: string; href: string }
  | { label: string; release: { invoiceId: string; then: string } };

export type NeedWords = { title: string; detail: string; action: NeedAction };

const days = (count: number) => plural(Math.abs(count), "day");

/** Nobody wants "in 0 days". */
function deadlineWords(daysLeft: number | null): string {
  if (daysLeft === null) return "The deadline starts with the disposal run.";
  if (daysLeft < 0) return `The nearest deadline passed ${days(daysLeft)} ago.`;
  if (daysLeft === 0) return "The nearest deadline is today.";
  if (daysLeft === 1) return "The nearest deadline is tomorrow.";
  return `The nearest deadline is in ${days(daysLeft)}.`;
}

/** One line of "Needs you today", in the office's words. */
export function needWords(item: NeedsYouItem, timeZone: string): NeedWords {
  switch (item.kind) {
    case "online_payment_problem": {
      const { payment } = item;
      return {
        title:
          item.count === 1
            ? `Look at the online payment of ${payment.customer}`
            : `Look at ${number(item.count)} online payments`,
        detail: `${item.count === 1 ? "" : `First ${payment.customer}. `}${payment.label}: ${payment.problem}`,
        action: {
          label: "Open the invoice",
          href: routes.invoice(payment.invoiceId),
        },
      };
    }
    case "invoice_overdue": {
      const { invoice } = item;
      if (item.count === 1) {
        return {
          title: `${invoice.customer} has not paid ${invoice.label}`,
          detail: [
            `${money(invoice.balanceCents)}, ${days(invoice.daysOverdue)} overdue.`,
            invoice.reportsHeld > 0 && "The report is held.",
          ]
            .filter(Boolean)
            .join(" "),
          action: {
            label: "Send reminder",
            href: routes.invoiceReminder(invoice.id),
          },
        };
      }
      return {
        title: `${plural(item.count, "invoice")} are overdue`,
        detail: `${money(item.cents)} in all. The longest: ${invoice.customer}, ${invoice.label}, ${days(invoice.daysOverdue)} overdue.`,
        action: {
          label: "Open overdue",
          href: routes.invoicesView("overdue"),
        },
      };
    }
    case "manifests_to_send":
      return {
        title:
          item.count === 1
            ? "1 manifest to send to the county"
            : `${number(item.count)} manifests to send to the county`,
        detail: deadlineWords(item.daysLeft),
        action: { label: "Review and send", href: routes.loads },
      };
    case "jobs_to_book": {
      const named = item.first.map((job) =>
        job.emergency ? `${job.place} emergency` : job.place,
      );
      const others = item.count - named.length;
      const parts = [
        ...named,
        others > 0 && plural(others, "other job"),
        item.dueContracts > 0 &&
          plural(item.dueContracts, "contract visit") + " due",
      ].filter((part): part is string => Boolean(part));
      const list =
        parts.length > 1
          ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`
          : (parts[0] ?? "");
      return {
        title:
          item.count === 0
            ? `${plural(item.dueContracts, "contract visit")} ${item.dueContracts === 1 ? "is" : "are"} due`
            : `${plural(item.count, "job")} ${item.count === 1 ? "is" : "are"} waiting for a time`,
        detail: [
          `${list}.`,
          item.handedBack > 0 &&
            `${plural(item.handedBack, "job")} handed back by a technician.`,
        ]
          .filter(Boolean)
          .join(" "),
        action:
          item.count === 0
            ? { label: "Open contracts", href: routes.contracts }
            : { label: "Book now", href: routes.dispatch },
      };
    }
    case "load_difference": {
      const { load } = item;
      const gap = Math.abs(load.gapGallons);
      return {
        title: `Load ${load.label} is ${plural(gap, "gallon")} ${load.gapGallons > 0 ? "short" : "over"}`,
        detail: [
          `${number(load.collectedGallons)} collected, ${number(load.receivedGallons)} received at the facility.`,
          item.count > 1 &&
            `${plural(item.count - 1, "other load")} also differ.`,
        ]
          .filter(Boolean)
          .join(" "),
        action: { label: "Add a note", href: routes.load(load.id) },
      };
    }
    case "reports_held":
      return item.invoices === 1
        ? {
            title:
              item.count === 1
                ? `${item.invoice.label} is paid, the report was not sent`
                : `${item.invoice.label} is paid, ${number(item.count)} reports were not sent`,
            detail: `${item.invoice.customer}. Releasing emails the report to the customer.`,
            action: {
              label: "Release report",
              release: {
                invoiceId: item.invoice.id,
                then: routes.invoice(item.invoice.id),
              },
            },
          }
        : {
            title: `${plural(item.count, "paid job")} have no report sent`,
            detail: `On ${number(item.invoices)} invoices paid in full, starting with ${item.invoice.label}.`,
            action: { label: "Open paid", href: routes.invoicesView("paid") },
          };
    case "contracts_renewing":
      return {
        title:
          item.count === 1
            ? "1 contract is due for renewal"
            : `${number(item.count)} contracts are due for renewal`,
        detail: `Worth ${money(item.yearlyCents)} a year${item.count > 1 ? " together" : ""}. The first renews on ${date(item.renewsOn)}.`,
        action: {
          label: "Open contracts",
          href: routes.contractsView("renewal_due"),
        },
      };
    case "quotes_waiting":
      return {
        title:
          item.count === 1
            ? "1 quote is waiting for an answer"
            : `${number(item.count)} quotes are waiting for an answer`,
        detail: `${money(item.cents)} in all. The oldest: job ${item.oldest.number}, ${item.oldest.place}, sent ${dateTime(item.oldest.sentAt, timeZone)}.`,
        action: { label: "Open quotes", href: routes.jobsView("quotes") },
      };
  }
}

/** "1 done, 1 on site, 4 to go". */
export function jobsWords(jobs: Dashboard["jobs"]): string {
  const parts = [
    jobs.done > 0 && `${number(jobs.done)} done`,
    jobs.onSite > 0 && `${number(jobs.onSite)} on site`,
    jobs.onTheWay > 0 && `${number(jobs.onTheWay)} on the way`,
    jobs.toGo > 0 && `${number(jobs.toGo)} to go`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "Nothing booked";
}

export const ROAD_PILL: Record<RoadState, { label: string; tone: Tone }> = {
  on_site: { label: "On site", tone: "blue" },
  on_the_way: { label: "On the way", tone: "amber" },
  between_visits: { label: "Between visits", tone: "neutral" },
  not_started: { label: "Not started", tone: "neutral" },
  done: { label: "Done for today", tone: "green" },
  no_visits: { label: "No visits", tone: "neutral" },
};

/** Where a truck is: "On site at Palm Diner since 10:34 AM". */
export function roadWords(
  truck: Dashboard["road"][number],
  timeZone: string,
): string {
  const at = truck.at ? time(truck.at, timeZone) : null;
  switch (truck.state) {
    case "on_site":
      return `On site at ${truck.place ?? "a visit"}${at ? ` since ${at}` : ""}`;
    case "on_the_way":
      return `On the way to ${truck.place ?? "a visit"}${at ? `, arriving ${at}` : ""}`;
    case "between_visits":
      return `Next: ${truck.place ?? "a visit"}${at ? ` at ${at}` : ""}`;
    case "not_started":
      return `First: ${truck.place ?? "a visit"}${at ? ` at ${at}` : ""}`;
    case "done":
      return `${plural(truck.done, "visit")} done today`;
    case "no_visits":
      return "Nothing booked today";
  }
}

/** "640 of 1,000 gallons on board. Room for 360 more." */
export function loadWords(truck: Dashboard["road"][number]): string {
  if (truck.onBoardGallons === 0) {
    return `Empty. ${number(truck.capacityGallons)} gallons free.`;
  }
  const room = truck.capacityGallons - truck.onBoardGallons;
  return `${number(truck.onBoardGallons)} of ${number(truck.capacityGallons)} gallons on board. ${
    room > 0
      ? `Room for ${number(room)} more.`
      : "Full: time for a disposal run."
  }`;
}

/** The two short lines under a day of the week. */
export function dayNotes(day: Dashboard["week"][number]): string[] {
  const notes: string[] = [];
  const gallons =
    day.when === "past"
      ? `${number(day.collectedGallons)} gal collected`
      : `${number(day.collectedGallons + day.plannedGallons)} gal planned`;
  if (day.closedReason && day.visits === 0) {
    return [day.closedReason, "No visits booked"];
  }
  if (
    day.visits === 0 &&
    day.disposalRuns.length === 0 &&
    day.emergenciesToBook === 0
  ) {
    return [day.when === "past" ? "Nothing collected" : "Nothing booked yet"];
  }
  notes.push(gallons);
  if (day.closedReason) notes.push(`Closed: ${day.closedReason}`);
  else if (day.emergenciesToBook > 0) {
    notes.push(
      `${plural(day.emergenciesToBook, "emergency", "emergencies")} to book`,
    );
  } else if (day.disposalRuns.length > 0) {
    notes.push(
      `Disposal run, ${day.disposalRuns.filter(Boolean).join(" and ") || "a truck"}`,
    );
  } else if (day.when === "past") {
    notes.push(day.toGo === 0 ? "All done" : `${number(day.toGo)} not done`);
  } else if (day.when === "today") {
    notes.push(`${number(day.done)} done, ${number(day.toGo)} to go`);
  }
  return notes;
}

/** "Good morning", where the company is. */
export function greeting(timeZone: string, now = new Date()): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now),
  );
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
