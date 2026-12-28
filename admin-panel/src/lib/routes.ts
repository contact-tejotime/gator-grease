/** What a new customer is added for: the page they go back to. */
export type AddedFor = "contract" | "job";

/** Reads the mark from the address; anything else means nothing. */
export const addedFor = (value: string | undefined): AddedFor | undefined =>
  value === "contract" || value === "job" ? value : undefined;

/**
 * Every address in the office site, in one place. Each module adds its own.
 */
export const routes = {
  home: "/",
  dashboard: (period: string) =>
    period === "today" ? "/" : `/?period=${period}`,
  reports: "/reports",
  /** One report over some days: a preset, or a first and last day. */
  report: (name: string, query: Record<string, string | null> = {}) => {
    const params = new URLSearchParams();
    if (name !== "revenue") params.set("report", name);
    for (const [key, value] of Object.entries(query)) {
      if (value) params.set(key, value);
    }
    const text = params.toString();
    return text ? `/reports?${text}` : "/reports";
  },
  /** The CSV file of a report, through the API proxy. */
  reportCsv: (name: string, rangeQuery: string) =>
    `/api/v1/reports/${name}.csv${rangeQuery}`,
  account: "/account",
  mailcrm: "/mailcrm",
  settings: "/settings",
  settingsTab: (tab: string) => `/settings?tab=${tab}`,
  search: "/search",

  dispatch: "/dispatch",
  /** The board on one day, in one view. The job opens in "Add booking". */
  dispatchAt: (day: string, view?: string, jobId?: string) => {
    const query = new URLSearchParams({ day });
    if (view && view !== "day") query.set("view", view);
    if (jobId) query.set("job", jobId);
    return `/dispatch?${query}`;
  },
  bookJob: (jobId: string) => `/dispatch?job=${jobId}`,
  handedBack: (jobId: string) => `/dispatch/handed-back/${jobId}`,

  contracts: "/contracts",
  contractsView: (view: string) => `/contracts?view=${view}`,
  newContract: "/contracts/new",
  newContractFor: (locationId: string) =>
    `/contracts/new?location=${locationId}`,
  contract: (id: string) => `/contracts/${id}`,

  jobs: "/jobs",
  jobsView: (view: string) => `/jobs?view=${view}`,
  newJob: "/jobs/new",
  newJobFor: (customerId: string) => `/jobs/new?customer=${customerId}`,
  jobsOf: (customerId: string) => `/jobs?period=all&customer=${customerId}`,
  job: (id: string) => `/jobs/${id}`,
  jobTab: (id: string, tab: string) => `/jobs/${id}?tab=${tab}`,

  customers: "/customers",
  newCustomer: "/customers/new",
  /** A new customer added for a contract: back to it with their location. */
  newCustomerFor: (then: AddedFor) => `/customers/new?then=${then}`,
  importCustomers: "/customers/import",
  customer: (id: string) => `/customers/${id}`,
  customerTab: (id: string, tab: string) => `/customers/${id}?tab=${tab}`,
  editCustomer: (id: string) => `/customers/${id}/edit`,
  newLocation: (customerId: string, then?: AddedFor) =>
    `/customers/${customerId}/locations/new${then ? `?then=${then}` : ""}`,
  location: (id: string) => `/locations/${id}`,

  invoices: "/invoices",
  invoicesView: (view: string) => `/invoices?view=${view}`,
  newInvoice: "/invoices/new",
  newInvoiceFor: (customerId: string) => `/invoices/new?customer=${customerId}`,
  invoice: (id: string) => `/invoices/${id}`,
  /** The invoice with "Send reminder" open, its addresses filled in. */
  invoiceReminder: (id: string) => `/invoices/${id}?remind=1`,
  invoicePdf: (id: string) => `/api/v1/invoices/${id}/pdf`,

  loads: "/loads",
  loadsView: (view: string) => `/loads?view=${view}`,
  load: (id: string) => `/loads/${id}`,
  manifest: (id: string) => `/manifests/${id}`,
  manifestPdf: (id: string) => `/api/v1/manifests/${id}/pdf`,

  forms: "/forms",
  form: (id: string) => `/forms/${id}`,
  /** Files the API makes: the browser opens them through the proxy. */
  reportPdf: (jobId: string) => `/api/v1/jobs/${jobId}/report/pdf`,
  photosZip: (jobId: string) => `/api/v1/jobs/${jobId}/photos.zip`,
  formExport: (id: string) => `/api/v1/forms/${id}/export`,
} as const;
