/** "Wednesday 23 December", in the company's time zone. */
export function longDate(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).formatToParts(date);
  const part = (type: string) =>
    parts.find((item) => item.type === type)?.value ?? "";
  return `${part("weekday")} ${part("day")} ${part("month")}`;
}

/** "Luis Ramos" is greeted as "Luis". */
export const firstName = (name: string) => name.split(" ")[0] ?? name;
