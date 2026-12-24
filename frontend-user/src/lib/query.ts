export type SearchParams = Record<string, string | string[] | undefined>;

/** Passes the named settings of a page address on to the API. */
export function pick(search: SearchParams, names: readonly string[]): string {
  const query = new URLSearchParams();
  for (const name of names) {
    const value = search[name];
    if (typeof value === "string" && value) query.set(name, value);
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}

export const one = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined;

/** An address with some of its settings changed. Null takes one out. */
export function withQuery(
  path: string,
  search: SearchParams,
  changes: Record<string, string | null>,
): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries({ ...search, ...changes })) {
    if (typeof value === "string" && value) query.set(name, value);
  }
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}
