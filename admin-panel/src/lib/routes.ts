/**
 * Every address in the office site, in one place. Each module adds its own.
 */
export const routes = {
  home: "/",
  account: "/account",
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
  newJob: "/jobs/new",
  newJobFor: (customerId: string) => `/jobs/new?customer=${customerId}`,
  jobsOf: (customerId: string) => `/jobs?period=all&customer=${customerId}`,
  job: (id: string) => `/jobs/${id}`,
  jobTab: (id: string, tab: string) => `/jobs/${id}?tab=${tab}`,

  customers: "/customers",
  newCustomer: "/customers/new",
  importCustomers: "/customers/import",
  customer: (id: string) => `/customers/${id}`,
  customerTab: (id: string, tab: string) => `/customers/${id}?tab=${tab}`,
  editCustomer: (id: string) => `/customers/${id}/edit`,
  newLocation: (customerId: string) => `/customers/${customerId}/locations/new`,
  location: (id: string) => `/locations/${id}`,

  invoices: "/invoices",
  invoicesView: (view: string) => `/invoices?view=${view}`,
  newInvoice: "/invoices/new",
  newInvoiceFor: (customerId: string) => `/invoices/new?customer=${customerId}`,
  invoice: (id: string) => `/invoices/${id}`,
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
