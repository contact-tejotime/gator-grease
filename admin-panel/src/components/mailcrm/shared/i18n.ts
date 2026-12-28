import en from "./en.json";

/** Every text on MailCRM's screens. Typed, so a wrong name fails the build. */
export const t = en;

/** Fills the {placeholders} of a text: format(t.mailcrm.leads.count, { n: 12 }). */
export function format(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (all, key: string) =>
    key in values ? String(values[key]) : all,
  );
}

/** The text for one or for many, filled in. {count} always works in it. */
export function plural(
  count: number,
  one: string,
  many: string,
  values: Record<string, string | number> = {},
): string {
  return format(count === 1 ? one : many, { count, ...values });
}
