import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Docker image holds only this output, without node_modules.
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,

  headers() {
    return Promise.resolve([
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Some addresses hold a secret token: never tell other sites.
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ]);
  },
};

export default nextConfig;
