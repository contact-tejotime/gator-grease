import type { Frequency, PreferredTime } from "./words";

export type Quote = {
  company: { name: string; phone: string | null; timeZone: string };
  number: number;
  customer: string;
  place: string;
  description: string;
  frequency: Frequency | null;
  lines: { description: string; quantity: number; unitPriceCents: number }[];
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  sentAt: string | null;
  acceptedAt: string | null;
  acceptedName: string | null;
  preferredTime: PreferredTime | null;
  state: "open" | "accepted" | "closed";
};

export const quotePath = (token: string) =>
  `/public/quotes/${encodeURIComponent(token)}`;
