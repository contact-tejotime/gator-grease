/**
 * Domain model for the Gator Grease CRM.
 *
 * This is the contract between the screens and the API that will feed them.
 * Pages hold the sample content from the design; only the photo pickers and
 * the rules in rules.ts import it so far.
 * Names follow the labels on the screens, and each group says which screens
 * show it (see docs/handoff-notes.md for the screen list).
 */

export type Id = string;
/** Calendar date, "2026-12-23". */
export type DateString = string;
/** Date and time with offset, "2026-12-23T10:30:00-05:00". */
export type DateTimeString = string;
/** Money in US cents, so $170.00 is 17000. Never store dollars as decimals. */
export type Cents = number;
export type Gallons = number;

/* ---------- Company, staff, trucks, prices (Office 13) ---------- */

/** Which portal a staff member can open. One person can hold several. */
export type PortalRole = "owner" | "office" | "technician";
export type StaffStatus = "invited" | "active" | "revoked";

export interface Staff {
  id: Id;
  name: string;
  /** Two letters shown in the avatar. */
  initials: string;
  roles: PortalRole[];
  mobile?: string;
  email?: string;
  status: StaffStatus;
  /** The truck a technician drives by default. */
  truckId?: Id;
}

export interface Truck {
  id: Id;
  name: string;
  /** Printed on the manifest. */
  capacityGallons: Gallons;
  tankCount: number;
}

/** Switches under "Rules" in settings. */
export interface CompanyRules {
  holdReportUntilPaid: boolean;
  /** Sent by email and by text, so the visit is never a surprise. */
  remindBeforeVisit: boolean;
  /** Charge the customer's saved card when the technician completes a visit. */
  chargeSavedCardOnCompletion: boolean;
  /**
   * Send the invoice with its payment link, by email and text, as soon as a
   * job is completed. On in the design: the client wants completion to start
   * the payment request.
   */
  sendInvoiceOnCompletion: boolean;
  /** Text the technician when a job is booked for them, moved or taken away. */
  notifyTechnicianOfBookings: boolean;
  technicianSeesPrices: boolean;
}

/** Used only for the profit estimate, which owner and office can see. */
export interface CostRates {
  laborPerHour: Cents;
  fuelPerJob: Cents;
  /** What the disposal facility charges. 18 cents in the design. */
  disposalPerGallon: Cents;
}

/**
 * Where the trucks are emptied. Saved once in settings and printed in part C
 * of every manifest; the design has one facility.
 */
export interface DisposalFacility {
  id: Id;
  name: string;
  address: string;
  permitNumber?: string;
}

/** Printed on every quote, invoice, service report and manifest. */
export interface Company {
  name: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  haulerLicenseNumber: string;
  logoUrl?: string;
  rules: CompanyRules;
  costRates: CostRates;
  disposalFacility: DisposalFacility;
}

export interface PriceListItem {
  /** Short code the office types, "100" or "$50 Off". */
  code: string;
  description: string;
  /** Negative for a discount. */
  unitPrice: Cents;
  /** Trap sizes this price covers, when it is a cleaning price. */
  capacityFrom?: Gallons;
  capacityTo?: Gallons;
  /**
   * Job categories that add this line by themselves. The "Extra" line of
   * $100.00 applies to after hours and emergency jobs.
   */
  appliesTo?: JobCategory[];
}

/* ---------- Customers and locations (Office 6 and 7, Customer E) ---------- */

export interface Contact {
  name: string;
  role?: string;
  phone?: string;
  email?: string;
}

export type PaymentTerms =
  { type: "days"; days: number } | { type: "cash_on_delivery" };

export type PaymentProvider = "stripe" | "paypal";

/**
 * A card or bank account the customer saved once, so later visits are charged
 * without asking again. Only the provider's reference is stored: card numbers
 * never reach this system.
 */
export interface SavedPaymentMethod {
  provider: PaymentProvider;
  /** The provider's reference for the saved card or account. */
  token: string;
  kind: "card" | "bank_account";
  /** "Visa" */
  brand?: string;
  last4: string;
  savedOn: DateString;
  /** The customer agreed to be charged after each completed visit. */
  autoPayAgreed: boolean;
}

export interface Customer {
  id: Id;
  name: string;
  /** Who receives quotes and invoices. */
  billingContact: Contact;
  /**
   * One address for the invoices, reports and manifests of every location.
   * A location can add its own copy.
   */
  documentsEmail: string;
  terms: PaymentTerms;
  /** How many people at the customer can sign in to the portal. */
  portalLoginCount: number;
  /** Empty until the customer saves a card on the payment page. */
  savedPaymentMethod?: SavedPaymentMethod;
}

export type TrapKind = "inside_trap" | "outside_interceptor";

export interface Trap {
  id: Id;
  kind: TrapKind;
  capacityGallons: Gallons;
  /** The crew's estimate, used when the customer does not know the size. */
  capacityEstimated?: boolean;
  /** "Under the dish sink". */
  position?: string;
  photoUrl?: string;
}

/** A restaurant. One customer can own several. */
export interface Location {
  id: Id;
  customerId: Id;
  name: string;
  address: string;
  city: string;
  /** Printed on the manifest, and decides which county receives it. */
  county: string;
  /** The person the technician meets and calls. */
  siteContact?: Contact;
  /** Door, gate code, allowed hours. Shown to the technician. */
  accessNotes?: string;
  /** Gets a copy of this location's documents, besides the customer's address. */
  documentsCopyEmail?: string;
  traps: Trap[];
}

/* ---------- Contracts and recurring jobs (Office 8) ---------- */

export type Frequency =
  "weekly" | "every_2_weeks" | "monthly" | "every_2_months" | "every_3_months";

export type ContractStatus =
  | "not_signed"
  | "active"
  | "renewal_due"
  | "price_increase_due"
  | "missed_service"
  | "cancel_requested"
  | "ended";

export interface Contract {
  id: Id;
  locationId: Id;
  jobTemplateId: Id;
  frequency: Frequency;
  /** Replaces the price list for visits under this contract. */
  pricePerVisit: Cents;
  signedOn?: DateString;
  renewsOn: DateString;
  /** Applied at renewal, 4 in the design. */
  yearlyIncreasePercent: number;
  status: ContractStatus;
  /**
   * fixed_date: each visit is booked on its date without the office.
   * flexible: the frequency is a guide. The visit shows as due ahead of time
   * and the office picks the day, so one area is served in one trip.
   */
  booking: "fixed_date" | "flexible";
  /** The booked date when fixed, the "due about" date when flexible. */
  nextVisitOn?: DateString;
  /** Used for the booking: the time when fixed, the preferred time when flexible. */
  visitDefaults?: {
    /** "08:00" */
    time: string;
    durationMinutes: number;
    technicianId: Id;
  };
  endsOn?: DateString;
}

/* ---------- Jobs and quotes (Office 2, 3 and 4, Customer A and B) ---------- */

/** The status column of the jobs list. Booking, payment and report have their own. */
export type JobStatus =
  "quote" | "work_order" | "in_progress" | "completed" | "unsuccessful";

/** Where the job came from. A contract visit never needs a quote. */
export type JobSource = "quote" | "contract" | "office";

/** after_hours and emergency add the extra charge from the price list. */
export type JobCategory = "standard" | "after_hours" | "emergency";

/**
 * The steps on the job card, in order. Worked out from the job, its booking,
 * its invoice and its report; it is not stored.
 */
export type JobStage =
  | "created"
  | "work_order"
  | "scheduled"
  | "in_progress"
  | "completed"
  | "invoiced"
  | "paid"
  | "report_sent";

export interface LineItem {
  priceListCode?: string;
  description: string;
  quantity: number;
  unitPrice: Cents;
}

export interface DiaryEntry {
  at: DateTimeString;
  /** A staff name, "office" or "system". */
  by: string;
  text: string;
}

/** What a new job starts from. Adds the form, the instructions and the manifest. */
export interface JobTemplate {
  id: Id;
  name: string;
  formId: Id;
  technicianInstructions: string;
  createsManifest: boolean;
}

export interface Quote {
  sentAt: DateTimeString;
  sentBy: Array<"email" | "text">;
  acceptedAt?: DateTimeString;
  /** The full name the customer typed to accept. */
  acceptedName?: string;
  preferredTime?: "mornings" | "afternoons" | "any";
}

export interface Job {
  id: Id;
  /** The short number people say: "job 17". */
  number: number;
  customerId: Id;
  locationId: Id;
  contractId?: Id;
  templateId: Id;
  source: JobSource;
  category: JobCategory;
  status: JobStatus;
  description: string;
  lines: LineItem[];
  tax: Cents;
  technicianInstructions?: string;
  purchaseOrder?: string;
  quote?: Quote;
  bookingId?: Id;
  serviceReportId?: Id;
  truckLoadId?: Id;
  manifestId?: Id;
  invoiceId?: Id;
  diary: DiaryEntry[];
}

/* ---------- Bookings (Office 5, Technician 1 and 2) ---------- */

/**
 * The technician moves a visit through these with the buttons on their phone.
 * handed_back: the technician cannot do it, and the office has to give it
 * another time or another technician.
 */
export type BookingStatus =
  "scheduled" | "on_my_way" | "on_site" | "done" | "handed_back" | "cancelled";

export interface Booking {
  id: Id;
  /** Empty for a disposal run or a site survey. */
  jobId?: Id;
  kind: "visit" | "disposal_run" | "site_survey";
  technicianId: Id;
  truckId?: Id;
  start: DateTimeString;
  durationMinutes: number;
  status: BookingStatus;
  /** Used to check the truck has room before the visit. */
  estimatedGallons?: Gallons;
}

export type HandBackReason =
  | "truck_full"
  | "running_late"
  | "no_site_access"
  | "equipment_problem"
  | "not_available"
  | "other";

/** Sent from "Cannot do a job" on the technician's phone (Technician 1a). */
export interface HandBack {
  bookingId: Id;
  technicianId: Id;
  reason: HandBackReason;
  note?: string;
  at: DateTimeString;
  /** What the office did with the job. Empty while it waits on the board. */
  outcome?: "rescheduled" | "reassigned";
}

/**
 * What the "technician on the way" link shows the customer (Customer B1).
 * It exists from "On my way" until the technician arrives.
 */
export interface VisitTracking {
  jobId: Id;
  technicianName: string;
  truckName: string;
  /** The phone number the Call button dials. */
  technicianPhone?: string;
  arrivesAbout: DateTimeString;
  minutesAway: number;
  truckPosition: { latitude: number; longitude: number; at: DateTimeString };
  destination: { latitude: number; longitude: number };
}

/* ---------- Service report (Office 9 and 11, Technician 3 and 4) ---------- */

export type AnswerType =
  | "date"
  | "text"
  | "long_text"
  | "number"
  /** A number added up from other answers, such as total gallons. */
  | "number_total"
  | "multiple_choice"
  | "single_choice"
  | "photo"
  | "signature";

export interface FormQuestion {
  number: number;
  text: string;
  answerType: AnswerType;
  required: boolean;
  helpText?: string;
  choices?: string[];
  /** Rule that hides the question. Not designed beyond a text field. */
  skipIf?: string;
}

export interface Form {
  id: Id;
  name: string;
  /** Label shown on jobs that use the form. */
  badge: string;
  /** The Word template the PDF is made from. */
  pdfTemplateFile: string;
  questions: FormQuestion[];
}

/** A photo question holds the ids of its photos: one question can have several. */
export type ReportAnswer =
  string | number | string[] | { photoIds: Id[] } | { signatureUrl: string };

/**
 * not_started and in_progress follow the technician. held: finished, waiting
 * for full payment. sent: emailed to the customer and shown in their portal.
 */
export type ReportStatus = "not_started" | "in_progress" | "held" | "sent";

export interface ServiceReport {
  id: Id;
  jobId: Id;
  formId: Id;
  /** Keyed by question number. Saved as a draft after every answer. */
  answers: Record<number, ReportAnswer>;
  /**
   * The damage question is asked twice: with the "before" photos and again
   * with the "after" photos. At most one note per stage.
   */
  damageNotes?: DamageNote[];
  status: ReportStatus;
  totalGallons?: Gallons;
  grayWaterGallons?: Gallons;
  fogGallons?: Gallons;
  completedAt?: DateTimeString;
  sentAt?: DateTimeString;
}

/* ---------- Photos (Technician 2a, Office 4a) ---------- */

/** The photo questions of the report. "other" stays on the job and is not printed. */
export type PhotoStage = "before" | "after" | "work_area" | "other";

/** A photo on its way from the phone. It waits on the phone without a signal. */
export type PhotoUploadStatus = "waiting" | "uploading" | "uploaded" | "failed";

export interface Photo {
  id: Id;
  jobId: Id;
  stage: PhotoStage;
  /** The report question it answers, when the technician took it. */
  questionNumber?: number;
  /** "Trap 1, lid on" */
  caption?: string;
  url: string;
  takenAt: DateTimeString;
  /** A staff name. */
  takenBy: string;
  /** technician: taken during the visit. office: added from the job card. */
  source: "technician" | "office";
  /** Where the phone was. Empty for photos added from the office. */
  position?: { latitude: number; longitude: number };
}

/**
 * The technician's answer to "any damage?", asked before work starts and
 * again after cleaning. It protects the company when a customer later says
 * the crew broke something.
 */
export interface DamageNote {
  jobId: Id;
  /** before: with the "before" photos. after: with the "after" photos. */
  stage: "before" | "after";
  damageSeen: boolean;
  /** Required when damage was seen: what and where. */
  description?: string;
  photoIds: Id[];
  recordedAt: DateTimeString;
  recordedBy: string;
}

/* ---------- Truck loads, disposal, manifests (Office 10 and 11) ---------- */

export type TruckLoadStatus = "open" | "disposed" | "closed";

export interface TruckLoadPickup {
  jobId: Id;
  manifestId?: Id;
  gallons: Gallons;
}

/** One per truckload, filled at the disposal facility. */
export interface DisposalReport {
  facilityName: string;
  /** Who drove the load to the facility. */
  takenBy: string;
  /** The person at the facility who received it. */
  facilityOperator: string;
  disposedOn: DateString;
  gallonsReceived: Gallons;
  ticketNumber: string;
  facilityPermitted: boolean;
  ticketPhotoUrl?: string;
  /** Required before closing when received and collected gallons differ. */
  note?: string;
}

export interface TruckLoad {
  /** "L-0042" */
  id: Id;
  truckId: Id;
  status: TruckLoadStatus;
  pickups: TruckLoadPickup[];
  disposal?: DisposalReport;
}

export type ManifestStatus = "waiting_for_disposal" | "ready_to_send" | "sent";

/**
 * Florida grease waste service manifest. Part A is the hauler, part B the
 * restaurant (signed on site, copy left there), part C the disposal facility.
 */
export interface Manifest {
  /** "M-1024" */
  id: Id;
  jobId: Id;
  truckLoadId: Id;
  county: string;
  removedOn: DateString;
  haulerSigned: boolean;
  originatorSigned: boolean;
  disposalSigned: boolean;
  status: ManifestStatus;
  sentOn?: DateString;
}

/* ---------- Invoices and payments (Office 12, Customer C and D) ---------- */

export type InvoiceStatus = "draft" | "sent" | "overdue" | "paid";
export type PaymentMethod = "card" | "bank_transfer" | "cash" | "check";

export interface Payment {
  at: DateTimeString;
  amount: Cents;
  method: PaymentMethod;
  /** Empty for cash and check. */
  provider?: PaymentProvider;
  /**
   * link: the customer paid from the invoice link. on_site: the technician
   * took it on their phone. saved_card: charged by itself after the visit.
   */
  channel: "link" | "on_site" | "saved_card" | "office";
  /** The technician who took an on-site payment. */
  takenBy?: Id;
}

export interface Invoice {
  /** "INV-0116" */
  id: Id;
  jobId: Id;
  customerId: Id;
  lines: LineItem[];
  tax: Cents;
  total: Cents;
  sentOn?: DateString;
  dueOn?: DateString;
  payments: Payment[];
}
