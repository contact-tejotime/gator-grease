import { SAMPLE, routes } from "./routes";

export type ScreenRole = "office" | "technician" | "customer";

export type Screen = {
  /** Name of the artboard on the design canvas. */
  design: string;
  role: ScreenRole;
  name: string;
  href: string;
  /** What the screen is for, in one line. */
  purpose: string;
};

/**
 * The 29 screens of the approved design, in the order of the flow. The ones
 * with a letter after the number (Office 4a and 5a, Technician 1a, 2a and
 * 4a, Customer B1) were added from what the client explained out loud in the
 * recording.
 * Drives the index page at "/" and the table in docs/handoff-notes.md.
 */
export const screens: Screen[] = [
  {
    design: "Office 1",
    role: "office",
    name: "Dashboard",
    href: routes.office.dashboard,
    purpose: "What needs the office today, trucks on the road, who owes money",
  },
  {
    design: "Office 2",
    role: "office",
    name: "Jobs list",
    href: routes.office.jobs,
    purpose: "Every quote, visit and invoice with status, payment and report",
  },
  {
    design: "Office 3",
    role: "office",
    name: "New job and quote",
    href: routes.office.newJob,
    purpose: "Create a job from a template, price it and send the quote",
  },
  {
    design: "Office 4",
    role: "office",
    name: "Job card",
    href: routes.office.job(SAMPLE.jobId),
    purpose:
      "One job: next step, billing, booking, diary, what it must produce",
  },
  {
    design: "Office 4a",
    role: "office",
    name: "Job photos",
    href: routes.office.jobPhotos(SAMPLE.jobId),
    purpose:
      "Before and after photos, damage noted, photos added by the office",
  },
  {
    design: "Office 5",
    role: "office",
    name: "Dispatch board",
    href: routes.office.dispatch,
    purpose: "Technicians and trucks by time of day, with jobs to schedule",
  },
  {
    design: "Office 5a",
    role: "office",
    name: "Job handed back",
    href: routes.office.handedBack(SAMPLE.handBackJobId),
    purpose:
      "A technician cannot go: reschedule the visit or assign someone else",
  },
  {
    design: "Office 6",
    role: "office",
    name: "Customers list",
    href: routes.office.customers,
    purpose: "Customers with next service, contract value and balance",
  },
  {
    design: "Office 7",
    role: "office",
    name: "Customer and locations",
    href: routes.office.customer(SAMPLE.customerId),
    purpose: "Billing details, locations, traps, site notes and history",
  },
  {
    design: "Office 8",
    role: "office",
    name: "Contracts and recurring jobs",
    href: routes.office.contracts,
    purpose: "Maintenance contracts that create their visits by themselves",
  },
  {
    design: "Office 9",
    role: "office",
    name: "Forms builder",
    href: routes.office.form(SAMPLE.formId),
    purpose: "The questions of the service report the technician fills in",
  },
  {
    design: "Office 10",
    role: "office",
    name: "Truck loads and disposal",
    href: routes.office.loads,
    purpose: "Gallons on each truck, disposal reports and manifests to send",
  },
  {
    design: "Office 11",
    role: "office",
    name: "Manifest and service report",
    href: routes.office.manifest(SAMPLE.manifestId),
    purpose: "The grease waste manifest, parts A to C, and the customer report",
  },
  {
    design: "Office 12",
    role: "office",
    name: "Invoices and report release",
    href: routes.office.invoices,
    purpose: "Invoices, payments, and reports held until paid in full",
  },
  {
    design: "Office 13",
    role: "office",
    name: "Settings, staff and prices",
    href: routes.office.settings,
    purpose: "Company details, staff access, price list, trucks and cost rates",
  },
  {
    design: "Technician 1",
    role: "technician",
    name: "Today",
    href: routes.tech.today,
    purpose: "The technician's jobs for the day and the truck load",
  },
  {
    design: "Technician 1a",
    role: "technician",
    name: "Cannot do a job",
    href: routes.tech.handBack(SAMPLE.handBackJobId),
    purpose: "Hand a job back so the office moves it or sends someone else",
  },
  {
    design: "Technician 2",
    role: "technician",
    name: "Job steps",
    href: routes.tech.job(SAMPLE.jobId),
    purpose: "Navigate, call, and the steps of one visit in order",
  },
  {
    design: "Technician 2a",
    role: "technician",
    name: "Before photos",
    href: routes.tech.photos(SAMPLE.jobId),
    purpose: "Take or upload photos of each trap and note damage already there",
  },
  {
    design: "Technician 3",
    role: "technician",
    name: "Service report",
    href: routes.tech.report(SAMPLE.jobId),
    purpose: "One question at a time: checks, measurements and photos",
  },
  {
    design: "Technician 4",
    role: "technician",
    name: "Sign and complete",
    href: routes.tech.sign(SAMPLE.jobId),
    purpose: "Hauler and customer signatures that close the visit",
  },
  {
    design: "Technician 4a",
    role: "technician",
    name: "Payment on site",
    href: routes.tech.pay(SAMPLE.jobId),
    purpose: "Take a card, cash or check from the customer before leaving",
  },
  {
    design: "Technician 5",
    role: "technician",
    name: "Job complete",
    href: routes.tech.done(SAMPLE.jobId),
    purpose: "What was saved and sent, gallons added to the truck, next job",
  },
  {
    design: "Customer A",
    role: "customer",
    name: "Accept quote",
    href: routes.customer.quote(SAMPLE.quoteJobId),
    purpose: "The quote link: price, and acceptance by typing a name",
  },
  {
    design: "Customer B",
    role: "customer",
    name: "Quote accepted",
    href: routes.customer.quoteAccepted(SAMPLE.quoteJobId),
    purpose: "Confirmation, what happens next, preferred time of day",
  },
  {
    design: "Customer B1",
    role: "customer",
    name: "Technician on the way",
    href: routes.customer.track(SAMPLE.jobId),
    purpose: "Live link: where the truck is and when the technician arrives",
  },
  {
    design: "Customer C",
    role: "customer",
    name: "Pay invoice",
    href: routes.customer.pay(SAMPLE.invoiceId),
    purpose: "The invoice link: balance due and payment",
  },
  {
    design: "Customer D",
    role: "customer",
    name: "Paid, report released",
    href: routes.customer.paid(SAMPLE.invoiceId),
    purpose: "Receipt, and the service report released by the payment",
  },
  {
    design: "Customer E",
    role: "customer",
    name: "Portal",
    href: routes.customer.portal,
    purpose: "Locations, things to do, service history and documents",
  },
];
