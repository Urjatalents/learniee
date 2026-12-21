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
