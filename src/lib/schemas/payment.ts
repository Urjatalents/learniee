import { z } from "zod";

/**
 * Input checks for the Parent payment routes (Razorpay order -> verify, Wallet).
 *
 * These only check SHAPE (right type, not empty, sane length). Prices, seats,
 * dates and ownership are still decided by the services - the client's numbers
 * are never trusted for money.
 */

const MAX_ID = 128;
const MAX_SIGNATURE = 512;

const id = (message: string) => z.string({ error: message }).trim().min(1, message).max(MAX_ID, message);

/** The three values Razorpay Checkout hands back after a payment. */
const razorpayResult = (message: string) => ({
  razorpayOrderId: z.string({ error: message }).trim().min(1, message).max(MAX_ID, message),
  razorpayPaymentId: z.string({ error: message }).trim().min(1, message).max(MAX_ID, message),
  razorpaySignature: z.string({ error: message }).trim().min(1, message).max(MAX_SIGNATURE, message),
});

const MISSING_RAZORPAY = "Missing Razorpay payment details.";
const MISSING_VERIFICATION = "Missing payment verification details.";

/** Anything is accepted; `parsePaymentMethod()` maps unknown values to the default. */
const paymentMethod = z.unknown();
/** Only an explicit `true` means "use the wallet" (same as the old `=== true`). */
const useWallet = z.unknown().transform((v) => v === true);

const dateKey = z.string().trim().max(10);
const weekdays = z.array(z.number().int().min(0).max(6)).max(7);

const PICK_DAYS = "Pick which days and what time classes should happen.";
const REQUIRED_IDS = "studentId, teacherId, and courseId are required.";

// ---- Enrollment ------------------------------------------------------------

const enrollmentFields = {
  studentId: id(REQUIRED_IDS),
  teacherId: id(REQUIRED_IDS),
  courseId: id(REQUIRED_IDS),
  subject: z.string().max(200).nullish(),
  sessionsPerMonth: z.number().optional(),
  noOfMonths: z.number().optional(),
  cycleStartDate: dateKey.optional(),
  planType: z.enum(["MONTHLY", "WEEKLY"]).optional(),
  scheduleDays: weekdays.min(1, PICK_DAYS),
  customDates: z.array(dateKey).max(62).optional(),
  scheduleTime: z.string({ error: PICK_DAYS }).trim().min(1, PICK_DAYS).max(5, PICK_DAYS),
};

/** POST /api/parent/enrollments/order */
export const enrollmentOrderSchema = z
  .object({ ...enrollmentFields, useWallet, paymentMethod })
  .loose();

/** POST /api/parent/enrollments/verify */
export const enrollmentVerifySchema = z
  .object({ ...enrollmentFields, ...razorpayResult(MISSING_RAZORPAY) })
  .loose();

/** POST /api/parent/enrollments/wallet */
export const enrollmentWalletSchema = z
  .object({
    ...enrollmentFields,
    requestId: z.string({ error: "requestId is required." }).trim().min(1, "requestId is required.").max(MAX_ID),
  })
  .loose();

// ---- Renewal ---------------------------------------------------------------

const renewalFields = {
  scheduleDays: weekdays.optional(),
  scheduleTime: z.string().trim().max(5).optional(),
  customDates: z.array(dateKey).max(62).optional(),
};

/** POST /api/parent/enrollments/[id]/renew/order (body may be empty) */
export const renewalOrderSchema = z.object({ ...renewalFields, useWallet, paymentMethod });

/** POST /api/parent/enrollments/[id]/renew/wallet */
export const renewalWalletSchema = z.object({
  ...renewalFields,
  requestId: z.string({ error: "requestId is required." }).trim().min(1, "requestId is required.").max(MAX_ID),
});

/** POST /api/parent/enrollments/[id]/renew/verify */
export const renewalVerifySchema = z.object(razorpayResult(MISSING_RAZORPAY));

// ---- Demo booking ----------------------------------------------------------

const demoFields = {
  studentId: id(REQUIRED_IDS),
  teacherId: id(REQUIRED_IDS),
  courseId: id(REQUIRED_IDS),
  subject: z.string().max(200).nullish(),
  scheduledAt: z
    .string({ error: "Pick a date and time for the demo before booking." })
    .trim()
    .min(1, "Pick a date and time for the demo before booking.")
    .max(40, "Pick a date and time for the demo before booking."),
};

/** POST /api/parent/demo-bookings/order */
export const demoBookingOrderSchema = z.object({ ...demoFields, paymentMethod }).loose();

/** POST /api/parent/demo-bookings/verify */
export const demoBookingVerifySchema = z
  .object({ ...demoFields, ...razorpayResult(MISSING_RAZORPAY) })
  .loose();

// ---- Demo coupons ----------------------------------------------------------

const couponQuantity = z.coerce
  .number({ error: "A valid coupon quantity is required." })
  .int("A valid coupon quantity is required.")
  .positive("A valid coupon quantity is required.")
  .max(1000, "A valid coupon quantity is required.");

/** POST /api/parent/demo-coupons/order */
export const demoCouponOrderSchema = z.object({ quantity: couponQuantity, paymentMethod });

/** POST /api/parent/demo-coupons/verify */
export const demoCouponVerifySchema = z.object({
  quantity: couponQuantity,
  ...razorpayResult(MISSING_RAZORPAY),
});

// ---- Wallet top-up ---------------------------------------------------------

/** POST /api/parent/wallet/order - the service enforces the min / max top-up. */
export const walletOrderSchema = z.object({
  amount: z.coerce
    .number({ error: "Enter a valid amount." })
    .positive("Enter a valid amount.")
    .finite("Enter a valid amount."),
  paymentMethod,
});

/** POST /api/parent/wallet/verify */
export const walletVerifySchema = z.object(razorpayResult(MISSING_VERIFICATION));

// ---- Community payment -----------------------------------------------------

/** POST /api/parent/communities/[id]/payment/order (body may be empty) */
export const communityOrderSchema = z.object({ paymentMethod });

/** POST /api/parent/communities/[id]/payment/verify */
export const communityVerifySchema = z.object(razorpayResult(MISSING_RAZORPAY));
