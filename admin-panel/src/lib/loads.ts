import type { Tone } from "@/components/ui";
import { date } from "@/lib/format";
import { routes } from "@/lib/routes";

/* Truck loads, disposal reports and manifests, as the API returns them. */

export type LoadStatus = "open" | "disposed" | "closed";
export type ManifestStatus = "waiting_for_disposal" | "ready_to_send" | "sent";

export type Pickup = {
  id: string;
  jobId: string | null;
  jobNumber: number | null;
  place: string | null;
  gallons: number;
  note: string | null;
  manifest: { id: string; label: string; status: ManifestStatus } | null;
};

export type Disposal = {
  facility: string | null;
  disposedOn: string | null;
  takenById: string | null;
  takenBy: string | null;
  operatorName: string | null;
  gallonsReceived: number | null;
  ticketNumber: string | null;
  ticketPhotoFileId: string | null;
  haulerName: string | null;
  haulerSignatureFileId: string | null;
  haulerSignedAt: string | null;
  operatorSignatureFileId: string | null;
  operatorSignedAt: string | null;
  note: string | null;
  recordedAt: string | null;
  recordedBy: string | null;
};

export type Load = {
  id: string;
  number: number;
  label: string;
  status: LoadStatus;
  openedAt: string;
  truck: {
    id: string;
    name: string;
    tankGallons: number[];
    capacityGallons: number;
  };
  pickups: Pickup[];
  collectedGallons: number;
  disposal: Disposal | null;
  gapGallons: number | null;
  gapText: string | null;
  signed: boolean;
  closedAt: string | null;
  closedBy: string | null;
  closeNote: string | null;
};

export type LoadsAnswer = {
  trucks: {
    id: string;
    name: string;
    capacityGallons: number;
    openLoad: Load | null;
  }[];
  toClose: Load[];
  closed: Load[];
};

export type ManifestRow = {
  id: string;
  number: number;
  label: string;
  status: ManifestStatus;
  removedOn: string;
  dueOn: string | null;
  daysLeft: number | null;
  job: { id: string; number: number };
  place: string;
  county: string;
  city: string;
  load: { id: string; label: string; status: LoadStatus } | null;
  sentAt: string | null;
};

export type FixPlace =
  | "company"
  | "location"
  | "customer"
  | "facility"
  | "load"
  | "report"
  | "authorities";

export type MissingItem = {
  part: "A" | "B" | "C" | "send";
  text: string;
  fix: FixPlace;
};

export type PrintedManifest = {
  number: string;
  hauler: {
    company: string;
    address: string;
    city: string;
    state: string;
    zip: string;
    county: string;
    phone: string;
    licenseNumber: string;
    contactName: string;
    contactEmail: string;
    driverName: string;
    truckCapacityGallons: number | null;
    tankGallons: (number | null)[];
    removalDate: string;
  };
  originator: {
    name: string;
    address: string;
    city: string;
    state: string;
    zip: string;
    county: string;
    phone: string;
    contactName: string;
    contactEmail: string;
    duringBusinessHours: boolean;
    removalDate: string;
    receptacle: Record<
      "interceptor" | "trap" | "outside" | "inside" | "other",
      boolean
    >;
    trapCondition: string;
    trapGallons: string[];
    haulerName: string;
    signedOn: string;
    operatorName: string;
  };
  disposal: {
    facility: string;
    contactName: string;
    address: string;
    city: string;
    state: string;
    zip: string;
    county: string;
    phone: string;
    disposedOn: string;
    gallonsReceived: number;
    certified: boolean;
    ticketNumber: string;
    haulerName: string;
    operatorName: string;
  } | null;
  signatures: Record<
    "hauler" | "originator" | "disposalHauler" | "operator",
    string | null
  >;
};

export type ManifestRule = {
  id?: string;
  state: string;
  form: string;
  days: number;
  countedFrom: "disposal" | "removal";
  yearsKept: number;
};

export type ManifestAnswer = {
  manifest: ManifestRow & {
    openForBusiness: boolean;
    sentToRestaurantAt: string | null;
    sentToCountyAt: string | null;
    sentToCityAt: string | null;
    sentHow: "email" | "hand" | null;
    sentBy: string | null;
    keepUntil: string | null;
  };
  job: {
    id: string;
    number: number;
    place: string;
    customerId: string;
    customer: string;
    locationId: string;
  };
  printed: PrintedManifest;
  missing: MissingItem[];
  recipients: {
    restaurant: string[];
    county: { name: string; email: string | null };
    city: { name: string; email: string | null; saved: boolean };
  };
  rule: ManifestRule;
  report: {
    status: "in_progress" | "held" | "sent";
    totalGallons: number | null;
    result: string | null;
    sentAt: string | null;
  } | null;
};

export type Facility = {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string;
  zip: string | null;
  county: string | null;
  phone: string | null;
  contactName: string | null;
  contactEmail: string | null;
  permitNumber: string | null;
  certified: boolean;
};

export const LOAD_STATUS: Record<LoadStatus, { label: string; tone: Tone }> = {
  open: { label: "Open", tone: "blue" },
  disposed: { label: "Emptied, to close", tone: "amber" },
  closed: { label: "Closed", tone: "neutral" },
};

export const MANIFEST_STATUS: Record<
  ManifestStatus,
  { label: string; tone: Tone }
> = {
  waiting_for_disposal: { label: "Waiting for disposal", tone: "neutral" },
  ready_to_send: { label: "Disposal signed", tone: "green" },
  sent: { label: "Sent", tone: "green" },
};

/** The deadline pill: days left out of 30, late, or sent. */
export function deadlineOf(
  row: Pick<ManifestRow, "status" | "daysLeft" | "sentAt">,
): { label: string; tone: Tone } {
  if (row.status === "sent") {
    return {
      label: row.sentAt
        ? `Sent ${date(row.sentAt.slice(0, 10), { year: undefined })}`
        : "Sent",
      tone: "green",
    };
  }
  if (row.daysLeft === null)
    return { label: "Waiting for disposal", tone: "neutral" };
  if (row.daysLeft < 0) {
    const late = -row.daysLeft;
    return {
      label: `Late by ${late} day${late === 1 ? "" : "s"}`,
      tone: "red",
    };
  }
  if (row.daysLeft === 0) return { label: "Due today", tone: "red" };
  return {
    label: `${row.daysLeft} day${row.daysLeft === 1 ? "" : "s"} left`,
    tone: row.daysLeft <= 14 ? "amber" : "neutral",
  };
}

/** Where to fix a missing item of a manifest. */
export function fixLink(
  fix: FixPlace,
  record: {
    jobId: string;
    customerId: string;
    locationId: string;
    loadId: string | null;
  },
): { href: string; label: string } {
  switch (fix) {
    case "company":
      return { href: routes.settingsTab("company"), label: "Company settings" };
    case "facility":
    case "authorities":
      return {
        href: routes.settingsTab("manifests"),
        label: "Manifest settings",
      };
    case "location":
      return {
        href: routes.location(record.locationId),
        label: "The restaurant",
      };
    case "customer":
      return {
        href: routes.customer(record.customerId),
        label: "The customer",
      };
    case "report":
      return {
        href: routes.jobTab(record.jobId, "report"),
        label: "The service report",
      };
    case "load":
      return record.loadId
        ? { href: routes.load(record.loadId), label: "The truck load" }
        : { href: routes.loads, label: "Truck loads" };
  }
}
