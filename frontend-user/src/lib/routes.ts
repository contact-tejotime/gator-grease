/**
 * Every address in the technician and customer site, in one place. Each
 * module adds its own.
 */
export const routes = {
  home: "/",
  account: "/account",
  tech: {
    today: "/tech",
    job: (id: string) => `/tech/jobs/${id}`,
    handBack: (id: string) => `/tech/jobs/${id}/hand-back`,
    /** One question of the service report, by its number. */
    report: (id: string, question?: number | null) =>
      question
        ? `/tech/jobs/${id}/report?q=${question}`
        : `/tech/jobs/${id}/report`,
    photos: (id: string, stage: string) => `/tech/jobs/${id}/photos/${stage}`,
    sign: (id: string) => `/tech/jobs/${id}/sign`,
    done: (id: string) => `/tech/jobs/${id}/done`,
    /** "Take payment": the payment on site, after completing. */
    pay: (id: string) => `/tech/jobs/${id}/pay`,
    /** The disposal run of one truck load. */
    disposal: (loadId: string) => `/tech/disposal/${loadId}`,
  },
  customer: {
    portal: "/portal",
    /** "Request a service", for one restaurant when it is given. */
    request: (locationId?: string) =>
      locationId
        ? `/portal/request?location=${encodeURIComponent(locationId)}`
        : "/portal/request",
    invoices: "/portal/invoices",
    /** Where the office's look at a customer's portal ends. */
    viewAsEnded: (left = false) =>
      left ? "/view-as/ended?left=1" : "/view-as/ended",
    quote: (token: string) => `/quote/${token}`,
    quoteAccepted: (token: string) => `/quote/${token}/accepted`,
    track: (token: string) => `/track/${token}`,
    times: (token: string) => `/times/${token}`,
    /** The invoice link: lines, balance and how to pay. */
    pay: (token: string) => `/pay/${token}`,
    paid: (token: string) => `/pay/${token}/paid`,
  },
} as const;
