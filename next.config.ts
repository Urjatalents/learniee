import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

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
    // Simple security headers for every page and API response. A strict
    // Content-Security-Policy is deliberately NOT here: it needs a careful
    // allow-list for Razorpay checkout, Google Fonts and S3 and is a separate job.
    const securityHeaders = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      // Nobody may embed our pages in another site (clickjacking).
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
      },
      // HTTPS only (Caddy already serves HTTPS). No includeSubDomains on purpose:
      // other hosts under the domain are not all on HTTPS yet.
      { key: "Strict-Transport-Security", value: "max-age=31536000" },
    ];

    return [
      { source: "/:path*", headers: securityHeaders },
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

// Sentry error tracking. Source-map upload only happens when SENTRY_AUTH_TOKEN
// (+ SENTRY_ORG / SENTRY_PROJECT) are set at build time; without them the build
// works exactly as before. Runtime reporting needs SENTRY_DSN (server) and
// NEXT_PUBLIC_SENTRY_DSN (browser, baked at build) - with neither set, Sentry
// stays off.
export default withSentryConfig(nextConfig, {
  silent: true,
  telemetry: false,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
});