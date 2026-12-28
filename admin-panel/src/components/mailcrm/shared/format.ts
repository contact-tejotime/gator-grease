/** "2026-12-28", or a full date and time → "Dec 28": the days of the chart. */
export function formatDayShort(iso: string): string {
  const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) ?? [];
  const date = year
    ? new Date(Number(year), Number(month) - 1, Number(day))
    : new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
