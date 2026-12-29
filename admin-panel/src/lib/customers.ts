import { number, plural } from "./format";
import type { ContractSummary } from "./jobs";

export type Customer = {
  id: string;
  name: string;
  billingName: string | null;
  billingPhone: string | null;
  billingAddress: string | null;
  billingCity: string | null;
  billingState: string | null;
  billingZip: string | null;
  documentsEmail: string | null;
  /** Days to pay. Null means payment at the visit. */
  termsDays: number | null;
  invoiceMode: "per_visit" | "combined";
  notes: string | null;
  archivedAt: string | null;
};

export type Trap = {
  id: string;
  number: number;
  kind: "inside_trap" | "outside_interceptor";
  capacityGallons: number;
  capacityEstimated: boolean;
  position: string | null;
  photoFileId: string | null;
};

export type Location = {
  id: string;
  customerId: string;
  name: string;
  address: string;
  city: string;
  state: string;
  zip: string | null;
  county: string;
  contactName: string | null;
  contactRole: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  managerName: string | null;
  managerPhone: string | null;
  accessNotes: string | null;
  businessHours: string | null;
  documentsCopyEmail: string | null;
  archivedAt: string | null;
  traps: Trap[];
};

export type LocationPage = Location & { customer: Customer };
/** The card a customer agreed to have charged after later visits. */
export type SavedCard = {
  /** "Visa ending 4242" */
  label: string;
  /** "12/2030" */
  expiry: string | null;
  agreedAt: string;
};

export type CustomerRecord = {
  customer: Customer;
  savedCard: SavedCard | null;
  locations: (Location & { contract: ContractSummary | null })[];
  contracts: ContractSummary[];
};

/** A customer to choose for a job, with the places the job can be at. */
export type CustomerChoice = Pick<Customer, "id" | "name"> & {
  locations: Pick<
    Location,
    | "id"
    | "name"
    | "address"
    | "city"
    | "state"
    | "zip"
    | "county"
    | "contactName"
    | "contactPhone"
  >[];
};

export type PortalUser = {
  id: string;
  name: string;
  email: string;
  mobile: string | null;
  status: "invited" | "active" | "revoked";
  lastLoginAt: string | null;
};

export type Authority = {
  id: string;
  kind: "county" | "city";
  name: string;
  state: string;
  manifestEmail: string | null;
};

const KINDS = {
  inside_trap: "inside trap",
  outside_interceptor: "outside interceptor",
} as const;

export const trapKind = (kind: Trap["kind"]) => KINDS[kind];

/** "2 inside traps, 50 gal each" or "1 inside trap, 100 gal; 1 outside…" */
export function trapsLabel(traps: Trap[]): string {
  if (traps.length === 0) return "No traps yet";
  return (Object.keys(KINDS) as Trap["kind"][])
    .map((kind) => {
      const own = traps.filter((trap) => trap.kind === kind);
      if (own.length === 0) return null;
      const sizes = [...new Set(own.map((trap) => trap.capacityGallons))];
      const size =
        sizes.length === 1
          ? `${number(sizes[0] ?? 0)} gal${own.length > 1 ? " each" : ""}`
          : `${own.map((trap) => number(trap.capacityGallons)).join(" and ")} gal`;
      return `${plural(own.length, KINDS[kind])}, ${size}`;
    })
    .filter(Boolean)
    .join("; ");
}

export const addressLine = (
  place: Pick<Location, "address" | "city" | "county">,
) => `${place.address}, ${place.city}, ${place.county} County`;

export const termsLabel = (days: number | null) =>
  days === null
    ? "Payment at the visit"
    : days === 0
      ? "Due right away"
      : plural(days, "day");
