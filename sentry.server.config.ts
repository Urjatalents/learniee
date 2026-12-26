import * as Sentry from "@sentry/nextjs";
import { scrubConsoleArguments, sentryDataCollection } from "./src/lib/sentryOptions";

// Off unless SENTRY_DSN is set, so local dev and CI builds send nothing.
Sentry.init({
  dsn: process.env.SENTRY_DSN,
  enabled: Boolean(process.env.SENTRY_DSN),
  environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV,
  // Errors only; no performance tracing. See sentryOptions.ts for what is NOT sent.
  tracesSampleRate: 0,
  dataCollection: sentryDataCollection,
  // Most routes catch their errors and only log them; report those logs too.
  integrations: [Sentry.captureConsoleIntegration({ levels: ["error"] })],
  beforeSend: scrubConsoleArguments,
});
