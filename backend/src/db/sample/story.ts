import { addDays, localDate, zonedMoment } from "../../lib/dates.ts";

/*
 * The visits of the prototype. Its story plays on 23 December 2026; here day
 * 0 is the day the sample data is added, so "today" always has work.
 */

export const TIME_ZONE = "America/New_York";
const today = () => localDate(new Date(), TIME_ZONE);

/** A calendar date some days from today. */
export const day = (offset: number) => addDays(today(), offset);

/** A clock time on that day, where the company is. */
export const at = (offset: number, time: string) =>
  zonedMoment(day(offset), time, TIME_ZONE);

export type SampleJob = {
  number: number;
  place: string;
  /** Day and time of the visit. */
  day: number;
  time: string;
  minutes: number;
  technician: "Luis Ramos" | "Drashya" | null;
  status: "quote" | "work_order" | "in_progress" | "completed";
  source: "contract" | "quote" | "office";
  gallons: number;
  category?: "emergency";
  discount?: boolean;
  frequency?: "every_2_weeks" | "monthly" | "every_2_months" | "every_3_months";
  description?: string;
};

const visit = (
  number: number,
  place: string,
  offset: number,
  gallons: number,
  frequency: SampleJob["frequency"],
  more: Partial<SampleJob> = {},
): SampleJob => ({
  number,
  place,
  day: offset,
  time: "09:00",
  minutes: 60,
  technician: "Luis Ramos",
  status: "completed",
  source: "contract",
  gallons,
  frequency,
  ...more,
});

export const SAMPLE_JOBS: SampleJob[] = [
  visit(1, "Bayside Grill", -91, 340, "every_3_months"),
  visit(2, "Tiki Hut", -63, 93, "monthly"),
  visit(3, "Mango Bar", -62, 92, "monthly"),
  visit(4, "Sunrise Cafe", -61, 205, "every_2_months"),
  visit(5, "Lakeside Deli", -51, 176, "monthly"),
  visit(6, "Palm Diner", -61, 91, "monthly", { discount: true }),
  visit(7, "Harbor Tacos", -42, 90, "monthly"),
  visit(8, "Reef Sushi", -40, 46, "every_2_weeks", { technician: "Drashya" }),
  visit(9, "Gulf Pizza", -33, 84, "monthly"),
  visit(10, "Tiki Hut", -32, 97, "monthly"),
  visit(11, "Palm Diner", -30, 88, "monthly", { discount: true }),
  visit(12, "Lakeside Deli", -21, 180, "monthly"),
  visit(13, "Reef Sushi", -12, 48, "every_2_weeks", { technician: "Drashya" }),
  visit(14, "Sunrise Cafe", -2, 210, "every_2_months"),
  visit(15, "Mango Bar", -1, 95, "monthly", { time: "13:00" }),
  visit(16, "Bayside Grill", 0, 335, "every_3_months", { time: "08:00" }),
  visit(17, "Palm Diner", 0, 96, "monthly", {
    time: "10:30",
    status: "in_progress",
    discount: true,
  }),
  visit(18, "Ocean Wok", 0, 100, "monthly", {
    status: "work_order",
    source: "quote",
    technician: null,
  }),
  visit(19, "Tiki Hut", 0, 100, undefined, {
    status: "work_order",
    source: "office",
    technician: null,
    category: "emergency",
    description: "Emergency backup",
  }),
  visit(20, "Gulf Pizza", 0, 90, "monthly", {
    time: "13:00",
    status: "work_order",
  }),
  visit(21, "Coral Cafe", 0, 120, "monthly", {
    time: "11:00",
    minutes: 90,
    status: "work_order",
    technician: "Drashya",
  }),
  visit(22, "Marina Cafe", 0, 125, "every_2_months", {
    time: "13:00",
    minutes: 90,
    status: "work_order",
    technician: "Drashya",
  }),
  visit(23, "Sunset Bakery", 0, 95, "every_2_months", {
    time: "15:30",
    minutes: 90,
    status: "work_order",
    technician: "Drashya",
  }),
  visit(24, "Reef Sushi", 1, 48, "every_2_weeks", {
    time: "11:00",
    status: "work_order",
    technician: "Drashya",
  }),
  visit(25, "Gulf Pizza Cape Coral", 0, 50, "monthly", {
    status: "quote",
    source: "quote",
    technician: null,
  }),
  visit(26, "Harbor Tacos", 0, 100, undefined, {
    status: "quote",
    source: "quote",
    technician: null,
    description: "One extra cleaning before the holidays",
  }),
];

export const EVERY: Record<NonNullable<SampleJob["frequency"]>, string> = {
  every_2_weeks: "Cleaning every 2 weeks",
  monthly: "Monthly cleaning",
  every_2_months: "Cleaning every 2 months",
  every_3_months: "Cleaning every 3 months",
};
