type Cell = string | number | null | undefined;

/**
 * One cell. A text that starts like a formula gets a quote mark in front:
 * Excel would run it, and a customer can choose their own name.
 */
function cell(value: Cell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** A CSV file that Excel opens with the right letters. */
export function csvFile(
  header: readonly string[],
  rows: readonly (readonly Cell[])[],
): string {
  return `\uFEFF${[header, ...rows]
    .map((row) => row.map(cell).join(","))
    .join("\r\n")}\r\n`;
}
