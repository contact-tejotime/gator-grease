/**
 * Every URL in the app, in one place. Pages link through these helpers, so a
 * route can move without a search and replace.
 */
export const routes = {
  home: "/",

  /** Office portal: owner and office staff. */
  office: {
    dashboard: "/office",
    jobs: "/office/jobs",
    newJob: "/office/jobs/new",
    job: (jobId: string) => `/office/jobs/${jobId}`,
    /** The Photos tab of the job card. */
    jobPhotos: (jobId: string) => `/office/jobs/${jobId}/photos`,
    dispatch: "/office/dispatch",
    /** A job a technician handed back: reschedule it or assign someone else. */
    handedBack: (jobId: string) => `/office/dispatch/handed-back/${jobId}`,
    customers: "/office/customers",
    customer: (customerId: string) => `/office/customers/${customerId}`,
    contracts: "/office/contracts",
    /** No list of forms is designed yet: next.config.ts redirects to the one form. */
    forms: "/office/forms",
    form: (formId: string) => `/office/forms/${formId}`,
    loads: "/office/loads",
    manifest: (manifestId: string) => `/office/manifests/${manifestId}`,
    invoices: "/office/invoices",
    settings: "/office/settings",
  },

  /** Technician portal: used on a phone, in the browser. */
  tech: {
    today: "/tech",
    job: (jobId: string) => `/tech/jobs/${jobId}`,
    /** Tell the office the technician cannot do this job. */
    handBack: (jobId: string) => `/tech/jobs/${jobId}/hand-back`,
    /** The photo questions of the service report. The design shows "before". */
    photos: (jobId: string) => `/tech/jobs/${jobId}/photos`,
    report: (jobId: string) => `/tech/jobs/${jobId}/report`,
    sign: (jobId: string) => `/tech/jobs/${jobId}/sign`,
    /** Payment taken on site, after the signatures. */
    pay: (jobId: string) => `/tech/jobs/${jobId}/pay`,
    done: (jobId: string) => `/tech/jobs/${jobId}/done`,
  },

  /** Customer pages: links sent by email or text, and the portal. */
  customer: {
    quote: (jobId: string) => `/quote/${jobId}`,
    quoteAccepted: (jobId: string) => `/quote/${jobId}/accepted`,
    /** "Technician on the way" link, sent when the technician sets off. */
    track: (jobId: string) => `/track/${jobId}`,
    pay: (invoiceId: string) => `/pay/${invoiceId}`,
    paid: (invoiceId: string) => `/pay/${invoiceId}/paid`,
    portal: "/portal",
  },
} as const;

/**
 * The records the design shows. Each detail page exists only for its sample
 * id until the page reads real data; any other id returns "not found".
 */
export const SAMPLE = {
  /** Palm Diner contract visit: the job card and the technician screens. */
  jobId: "17",
  /** Ocean Wok: the quote sent to a new customer. */
  quoteJobId: "18",
  /** Gulf Pizza, 1:00 PM: the job the technician hands back to the office. */
  handBackJobId: "20",
  /** Coastal Kitchens LLC, with three locations. */
  customerId: "coastal-kitchens",
  /** The 23-question service report. */
  formId: "grease-trap-service-report",
  /** Lakeside Deli manifest, signed and waiting to be sent. */
  manifestId: "M-1024",
  /** Bayside Grill invoice, unpaid, report held. */
  invoiceId: "INV-0116",
} as const;
