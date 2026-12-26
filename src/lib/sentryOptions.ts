/**
 * Privacy settings shared by the server, edge and browser Sentry configs.
 *
 * Sentry's defaults attach cookies, headers and request bodies to an event.
 * Here that would include the login cookies and passwords / payment details,
 * so everything is switched off: an event carries the error, the stack trace
 * and the URL path only.
 */
export const sentryDataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [] as [],
  urlQueryParams: false,
};

/**
 * For events made from console.error: keeps the log label (e.g. "Parent wallet
 * GET error:") and drops the raw arguments, which can hold personal or payment
 * data.
 */
export function scrubConsoleArguments<T extends { extra?: Record<string, unknown> }>(event: T): T {
  const args = event.extra?.arguments;

  if (event.extra && Array.isArray(args)) {
    if (typeof args[0] === "string") event.extra.log = args[0].slice(0, 200);
    delete event.extra.arguments;
  }

  return event;
}
