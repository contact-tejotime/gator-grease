import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,

  async redirects() {
    return [
      {
        // The design has one form and no list of forms. Until the list
        // exists, "Forms" in the sidebar opens that form. Remove this when
        // src/app/office/forms/page.tsx is built.
        source: "/office/forms",
        destination: "/office/forms/grease-trap-service-report",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
