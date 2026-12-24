/* Words for what the API sends, the same on every page. */

export type Frequency =
  "weekly" | "every_2_weeks" | "monthly" | "every_2_months" | "every_3_months";
export type PreferredTime = "mornings" | "afternoons" | "any";

export const FREQUENCIES: Record<Frequency, string> = {
  weekly: "Every week",
  every_2_weeks: "Every 2 weeks",
  monthly: "Every month",
  every_2_months: "Every 2 months",
  every_3_months: "Every 3 months",
};
export const frequencyLabel = (value: Frequency | null) =>
  value ? FREQUENCIES[value] : "One time";

export const PREFERRED: Record<PreferredTime, string> = {
  mornings: "Mornings",
  afternoons: "Afternoons",
  any: "Any time",
};
