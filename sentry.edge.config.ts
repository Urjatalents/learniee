import * as Sentry from "@sentry/nextjs";
import { scrubConsoleArguments, sentryDataCollection } from "./src/lib/sentryOptions";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  enabled: Boolean(process.env.SENTRY_DSN),
  environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV,
  tracesSampleRate: 0,
  dataCollection: sentryDataCollection,
  // Most routes catch their errors and only log them; report those logs too.
  integrations: [Sentry.captureConsoleIntegration({ levels: ["error"] })],
  beforeSend: scrubConsoleArguments,
});
