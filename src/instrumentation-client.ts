import * as Sentry from "@sentry/nextjs";
import { sentryDataCollection } from "@/lib/sentryOptions";

// Baked in at build time (NEXT_PUBLIC_*). Empty = browser reporting off.
Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN),
  tracesSampleRate: 0,
  dataCollection: sentryDataCollection,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
