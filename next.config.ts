import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

/**
 * Content-Security-Policy: the only places the browser may load things from.
 * Built once, at build time (rebuild after changing the Sentry DSN, the S3
 * bucket or the region). A new third-party script, iframe or API called from
 * the browser must be added here or the browser blocks it.
 *
 * 'unsafe-inline' for scripts stays: Next.js writes inline scripts into every
 * page, and removing it needs per-request nonces, which would turn off page
 * caching for the public pages.
 */
function contentSecurityPolicy(): string {
  const isDev = process.env.NODE_ENV === "development";
  const region = process.env.AWS_REGION || "ap-south-1";
  const bucket = process.env.AWS_S3_BUCKET_NAME || "*";
  // Uploads (PUT) and private files (GET) go straight from the browser to S3.
  const s3 = [`https://${bucket}.s3.${region}.amazonaws.com`, `https://${bucket}.s3.amazonaws.com`];
  // Checkout uses several razorpay.com hosts (script, iframe, API, logging).
  const razorpay = "https://*.razorpay.com";

  // Browser errors and blocked-content reports go to Sentry when it is set up.
  const sentryConnect: string[] = [];
  let reportUri = "";
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (dsn) {
    const url = new URL(dsn);
    sentryConnect.push(url.origin);
    reportUri = `${url.origin}/api/${url.pathname.replace(/^\//, "")}/security/?sentry_key=${url.username}`;
  }

  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", razorpay, ...(isDev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'", razorpay],
    "img-src": ["'self'", "data:", "blob:", ...s3, razorpay],
    "media-src": ["'self'", "blob:", ...s3],
    "font-src": ["'self'", "data:", razorpay],
    "connect-src": ["'self'", ...s3, razorpay, ...sentryConnect, ...(isDev ? ["ws:"] : [])],
    // blob: = the PDF preview shown before a document is uploaded.
    "frame-src": ["'self'", "blob:", razorpay],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
    "form-action": ["'self'", razorpay],
    "base-uri": ["'self'"],
    "object-src": ["'none'"],
    "frame-ancestors": ["'none'"],
    ...(isDev ? {} : { "upgrade-insecure-requests": [] }),
    ...(reportUri ? { "report-uri": [reportUri] } : {}),
  };

  return Object.entries(directives)
    .map(([name, values]) => [name, ...values].join(" "))
    .join("; ");
}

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
    // Security headers for every page and API response.
    const securityHeaders = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      // Nobody may embed our pages in another site (clickjacking).
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Content-Security-Policy", value: contentSecurityPolicy() },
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