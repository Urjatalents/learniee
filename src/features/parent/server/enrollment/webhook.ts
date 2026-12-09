import { generateInvoiceForPayment } from "@/features/shared/server/invoice.service";
import { notifyEnrollmentCreated } from "@/features/shared/server/notificationTriggers.service";
import { processReferralRewardForNewEnrollment } from "@/features/shared/server/referral.service";
import { prisma } from "@/lib/prisma";
import { matchPaidAmount } from "@/lib/transactionCharges";
import {
    getRazorpayClient
} from "@/lib/razorpay";
import {
    EnrollmentStatus,
    InvoiceType
} from "@prisma/client";
import { refundEnrollmentToWallet } from "@/features/shared/server/enrollmentApproval/instantRefund";
import { buildEnrollmentCreateData, parseInputFromNotes, priceOptionsFromNotes } from './notes';
import { priceEnrollment } from './pricing';
import { WalletError } from "@/features/shared/server/wallet/core";
import { applyWalletPortion, createPaidEnrollment } from './walletPart';

/**
 * Reconciliation path used ONLY by the Razorpay webhook
 * (src/app/api/webhooks/razorpay/route.ts) for `payment.captured`
 * events on `kind: "enrollment"` orders. Unlike
 * `verifyEnrollmentPayment()`, there's no browser-side checkout
 * signature here — the webhook route itself is the trust boundary
 * (it verifies `X-Razorpay-Signature` against the raw body before
 * ever calling this). This is the safety net for the case where the
 * client paid successfully but never called `/verify` (closed tab,
 * lost network, etc.) — without it, Razorpay would have captured
 * money for an Enrollment that never got created.
 *
 * Idempotent on `razorpayOrderId`, same as `verifyEnrollmentPayment()`.
 */
export async function reconcileEnrollmentFromWebhook(
  orderId: string,
  paymentId: string,
) {
  const existing = await prisma.enrollment.findUnique({
    where: { razorpayOrderId: orderId },
  });

  if (existing) {
    return existing;
  }

  const razorpay = getRazorpayClient();
  const order = await razorpay.orders.fetch(orderId);

  if (order.status !== "paid") {
    return null;
  }

  const notes = (order.notes ?? {}) as Record<string, unknown>;

  if (notes.kind !== "enrollment") {
    return null;
  }

  const input = parseInputFromNotes(notes);
  const parentId = String(notes.parentId ?? "");

  if (!parentId || !input.studentId || !input.teacherId || !input.courseId) {
    console.error("Razorpay webhook: enrollment order missing notes", orderId);
    return null;
  }

  const priced = await priceEnrollment(
    parentId,
    input,
    priceOptionsFromNotes(notes),
  );
  const { walletAmount, cardCharge, paidPriced } = applyWalletPortion(priced, notes);
  // UPI orders carry a transaction charge on top of `cardCharge`.
  const paid = matchPaidAmount(Number(order.amount), cardCharge);

  if (!paid.ok) {
    console.error("Razorpay webhook: enrollment amount mismatch", orderId);
    return null;
  }

  let enrollment;
  let slotTaken = false;

  try {
    ({ enrollment, slotTaken } = await createPaidEnrollment({
      data: buildEnrollmentCreateData({
        parentId,
        input,
        priced: {
          ...paidPriced,
          transactionChargeAmount: paid.transactionCharge,
          amountPayable: Math.round((paidPriced.amountPayable + paid.transactionCharge) * 100) / 100,
        },
        orderId,
        paymentId,
      }),
      parentId,
      walletAmount,
      subject: priced.subject,
    }));
  } catch (err) {
    if (err instanceof WalletError) {
      console.error(
        `[enrollment-reconcile] NEEDS MANUAL REVIEW: card part captured but the wallet portion could not be taken (order ${orderId}, payment ${paymentId}, parent ${parentId})`,
      );
      return null;
    }

    throw err;
  }

  // Another parent's payment took this slot first (Patch 2): refund to the
  // Wallet, keep the receipt, and never tell the teacher about it.
  if (slotTaken) {
    await refundEnrollmentToWallet({
      enrollmentId: enrollment.id,
      trigger: "SLOT_TAKEN",
      allowedStatuses: [EnrollmentStatus.CANCELLED],
    });

    try {
      await generateInvoiceForPayment({
        type: InvoiceType.ENROLLMENT_PAYMENT,
        payerId: parentId,
        amount: Number(enrollment.amountPaid),
        description: `Enrollment payment${priced.subject ? ` — ${priced.subject}` : ""}`,
        referenceType: "ENROLLMENT",
        referenceId: enrollment.id,
        razorpayOrderId: enrollment.razorpayOrderId,
        razorpayPaymentId: enrollment.razorpayPaymentId,
      });
    } catch (err) {
      console.error("Invoice generation failed (webhook slot-taken enrollment):", err);
    }

    return enrollment;
  }

  // Same Refer & Earn hook as verifyEnrollmentPayment() — this path
  // exists specifically for the "paid but /verify never got called"
  // case, so it needs the same reward trigger, not just the happy
  // path.
  try {
    await processReferralRewardForNewEnrollment(parentId, enrollment.id);
  } catch (err) {
    console.error("Referral reward processing failed (webhook enrollment still succeeded):", err);
  }

  await notifyEnrollmentCreated(enrollment.id);

  // Same Invoice hook as verifyEnrollmentPayment() — this path is
  // the safety net for a payment that captured on Razorpay's side
  // but whose client never confirmed back, so it needs the same
  // receipt written, not just the happy path.
  try {
    await generateInvoiceForPayment({
      type: InvoiceType.ENROLLMENT_PAYMENT,
      payerId: parentId,
      amount: Number(enrollment.amountPaid),
      description: `Enrollment payment${walletAmount > 0 ? ` (₹${walletAmount} from wallet)` : ""}${priced.subject ? ` — ${priced.subject}` : ""}`,
      referenceType: "ENROLLMENT",
      referenceId: enrollment.id,
      razorpayOrderId: enrollment.razorpayOrderId,
      razorpayPaymentId: enrollment.razorpayPaymentId,
    });
  } catch (err) {
    console.error("Invoice generation failed (webhook enrollment still succeeded):", err);
  }

  return enrollment;
}
