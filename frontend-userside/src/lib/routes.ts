/**
 * Every address in the technician and customer site, in one place. Each
 * module adds its own.
 */
export const routes = {
  home: "/",
  account: "/account",
  tech: { today: "/tech" },
  customer: { portal: "/portal" },
} as const;
