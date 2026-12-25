import { z } from "zod";
import type { AppContext } from "../../context.ts";
import { sendDownload } from "../../http/download.ts";
import { access, route } from "../../http/route.ts";
import { calendarDate } from "../../http/validation.ts";
import { readDashboard } from "./dashboard.ts";
import { readNavCounts } from "./nav-counts.ts";
import { readNeedsYou } from "./needs-you.ts";
import { PERIODS } from "./periods.ts";
import {
  csvName,
  gallonsCsv,
  gallonsReport,
  receivablesCsv,
  receivablesReport,
  revenueCsv,
  revenueReport,
  technicianReport,
  techniciansCsv,
  type AskedRange,
} from "./reports.ts";

const office = access.roles("owner", "office");

/** A day of this century: enough for any record, and the charts stay sane. */
const reportDate = calendarDate.refine(
  (value) => value >= "2000-01-01" && value <= "2099-12-31",
  "Choose a date between 2000 and 2099.",
);

/** The first and last day of a report, both included. Either may be left out. */
const rangeQuery = z
  .object({
    from: reportDate.nullable().default(null),
    to: reportDate.nullable().default(null),
  })
  .refine((range) => !range.from || !range.to || range.from <= range.to, {
    path: ["to"],
    message: "Choose a last day on or after the first.",
  });

type Report<T> = {
  name: string;
  file: string;
  read: (
    context: AppContext,
    companyId: string,
    range: AskedRange,
  ) => Promise<T>;
  csv: (report: T) => string;
};

const report = <T>(definition: Report<T>) => [
  route({
    method: "get",
    path: `/reports/${definition.name}`,
    access: office,
    query: rangeQuery,
    handler: ({ context, user, query }) =>
      definition.read(context, user.companyId, query),
  }),
  route({
    method: "get",
    path: `/reports/${definition.name}.csv`,
    access: office,
    query: rangeQuery,
    handler: async ({ context, user, query, response }) =>
      sendDownload(response, {
        name: csvName(definition.file, query),
        type: "text/csv; charset=utf-8",
        attachment: true,
        data: definition.csv(
          await definition.read(context, user.companyId, query),
        ),
      }),
  }),
];

export const dashboardRoutes = [
  route({
    method: "get",
    path: "/dashboard",
    access: office,
    query: z.object({ period: z.enum(PERIODS).default("today") }),
    handler: ({ context, user, query }) =>
      readDashboard(context, user.companyId, query.period),
  }),
  route({
    method: "get",
    path: "/dashboard/needs-you",
    access: office,
    handler: ({ context, user }) => readNeedsYou(context, user.companyId),
  }),
  route({
    method: "get",
    path: "/nav-counts",
    access: office,
    handler: ({ context, user }) => readNavCounts(context, user.companyId),
  }),
  ...report({
    name: "revenue",
    file: "revenue-by-customer",
    read: revenueReport,
    csv: revenueCsv,
  }),
  ...report({
    name: "gallons",
    file: "gallons-and-disposal",
    read: gallonsReport,
    csv: gallonsCsv,
  }),
  ...report({
    name: "technicians",
    file: "technician-jobs-and-hours",
    read: technicianReport,
    csv: techniciansCsv,
  }),
  ...report({
    name: "receivables",
    file: "unpaid-invoices",
    read: receivablesReport,
    csv: receivablesCsv,
  }),
];
