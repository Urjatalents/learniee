/**
 * Tiny event bridge so any payment flow (enrollment, demo, renewal, wallet)
 * can show the same "Payment cancelled" popup without owning UI state.
 * `PaymentCancelledHost` (mounted once in the Parent layout) listens for it.
 */
export const PAYMENT_CANCELLED_EVENT = "learniee:payment-cancelled";

export function announcePaymentCancelled() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PAYMENT_CANCELLED_EVENT));
}
