/**
 * A value the sample data or a template left to fill in, like "[NUMBER]".
 * The state would get it as it is, so it counts as missing.
 */
export const isPlaceholder = (value: unknown): value is string =>
  typeof value === "string" && /^\[[^\]]+\]$/.test(value.trim());
