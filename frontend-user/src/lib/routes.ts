/**
 * Every address in the technician and customer site, in one place. Each
 * module adds its own.
 */
export const routes = {
  home: "/",
  account: "/account",
  tech: {
    today: "/tech",
    job: (id: string) => `/tech/jobs/${id}`,
    handBack: (id: string) => `/tech/jobs/${id}/hand-back`,
  },
  customer: {
    portal: "/portal",
    quote: (token: string) => `/quote/${token}`,
    quoteAccepted: (token: string) => `/quote/${token}/accepted`,
    track: (token: string) => `/track/${token}`,
    times: (token: string) => `/times/${token}`,
  },
} as const;
