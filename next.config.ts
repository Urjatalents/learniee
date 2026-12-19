import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: 'standalone',
  /* config options here */
  reactCompiler: true,
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ["lucide-react"],
  },
  // Files in /public are served with max-age=0 by default; cache the static
  // images for a day (+ a week of stale-while-revalidate) so repeat visits are instant.
  async headers() {
    return [
      {
        source: "/images/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
    ];
  },
  outputFileTracingIncludes: {
    "/api/**/*": ["./certs/rds-global-bundle.pem"],
    // Public pages that read the DB (blog, home latest-posts, sitemap).
    "/": ["./certs/rds-global-bundle.pem"],
    "/blog/**/*": ["./certs/rds-global-bundle.pem"],
    "/courses": ["./certs/rds-global-bundle.pem"],
    "/courses/**/*": ["./certs/rds-global-bundle.pem"],
    "/counselling/**/*": ["./certs/rds-global-bundle.pem"],
    "/sitemap.xml": ["./certs/rds-global-bundle.pem"],
  },
};

export default nextConfig;