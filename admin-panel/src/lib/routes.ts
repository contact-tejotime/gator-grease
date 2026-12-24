/**
 * Every address in the office site, in one place. Each module adds its own.
 */
export const routes = {
  home: "/",
  account: "/account",
  settings: "/settings",
  settingsTab: (tab: string) => `/settings?tab=${tab}`,
  search: "/search",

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
} as const;
