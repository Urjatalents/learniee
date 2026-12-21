import { NextResponse } from "next/server";

import { requireVerifiedParentId } from "@/features/parent/server/verifiedAuth";
import {
  verifyEnrollmentPayment,
  EnrollmentError,
  type VerifyEnrollmentPaymentInput,
} from "@/features/parent/server/enrollment.service";
import { logActivity } from "@/features/shared/server/activityLog.service";
import { enrollmentVerifySchema } from "@/lib/schemas/payment";
import { parseJsonBody } from "@/lib/validation";

/**
 * POST
 *
 * Step 2 of the paid-enrollment flow. Called by the client after
 * Razorpay Checkout's `handler` callback fires with a successful
 * payment. Re-verifies everything server-side (signature, order
 * status/amount via Razorpay's API, pricing) before creating the
 * Enrollment row — see enrollment.service.ts.
 */
export async function POST(req: Request) {
  try {
    const parent = await requireVerifiedParentId(req);

    if ("error" in parent) {
      return parent.error;
    }

    const parsed = await parseJsonBody(req, enrollmentVerifySchema);

    if ("error" in parsed) {
      return parsed.error;
    }

    const input = parsed.data as VerifyEnrollmentPaymentInput;

    const enrollment = await verifyEnrollmentPayment(parent.parentId, input);

    await logActivity({
      action: "PAYMENT_ENROLLMENT",
      actorRole: "PARENT",
      actorId: parent.parentId,
      description: `Enrollment payment received — ₹${enrollment.amountPaid} (Enrollment ${enrollment.id}).`,
      metadata: {
        enrollmentId: enrollment.id,
        amount: Number(enrollment.amountPaid),
        razorpayPaymentId: enrollment.razorpayPaymentId,
      },
    });

    return NextResponse.json({ success: true, enrollment }, { status: 201 });
  } catch (error) {
    if (error instanceof EnrollmentError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }

    console.error("Parent enrollments/verify POST error:", error);

    return NextResponse.json(
      { error: "Failed to confirm enrollment payment." },
      { status: 500 },
    );
  }
}
