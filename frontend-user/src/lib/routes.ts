/**
 * Every address in the technician and customer site, in one place. Each
 * module adds its own.
 */
export const routes = {
  home: "/",
  account: "/account",
  tech: { today: "/tech" },
  customer: {
    portal: "/portal",
    quote: (token: string) => `/quote/${token}`,
    quoteAccepted: (token: string) => `/quote/${token}/accepted`,
  },
} as const;
