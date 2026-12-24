import type { frequency, jobCategory } from "../../db/schema/index.ts";

export type Frequency = (typeof frequency.enumValues)[number];

const FREQUENCY: Record<Frequency, string> = {
  weekly: "Every week",
  every_2_weeks: "Every 2 weeks",
  monthly: "Every month",
  every_2_months: "Every 2 months",
  every_3_months: "Every 3 months",
};
export const frequencyLabel = (value: Frequency | null) =>
  value ? FREQUENCY[value] : "One time";

const CATEGORY: Record<(typeof jobCategory.enumValues)[number], string> = {
  standard: "Standard",
  after_hours: "After hours",
  emergency: "Emergency",
};
export const categoryLabel = (value: keyof typeof CATEGORY) => CATEGORY[value];
