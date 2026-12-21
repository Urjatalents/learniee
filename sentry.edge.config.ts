import * as Sentry from "@sentry/nextjs";
import { sentryDataCollection } from "./src/lib/sentryOptions";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  enabled: Boolean(process.env.SENTRY_DSN),
  environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV,
  tracesSampleRate: 0,
  dataCollection: sentryDataCollection,
});
