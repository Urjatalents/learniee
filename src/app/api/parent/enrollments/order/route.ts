import { parsePaymentMethod } from "@/lib/transactionCharges";
import { NextResponse } from "next/server";

import { requireVerifiedParentId } from "@/features/parent/server/verifiedAuth";
import { getRazorpayKeyId } from "@/lib/razorpay";
import {
  createEnrollmentOrder,
  EnrollmentError,
  type CreateEnrollmentInput,
} from "@/features/parent/server/enrollment.service";
import { enrollmentOrderSchema } from "@/lib/schemas/payment";
import { parseJsonBody } from "@/lib/validation";

/**
 * POST
 *
 * Step 1 of the paid-enrollment flow. Prices the enrollment
 * server-side and creates a Razorpay Order for the total amount —
 * writes nothing to the DB. The client opens Razorpay Checkout
 * against the returned order, then calls
 * `/api/parent/enrollments/verify` with the checkout result.
 */
export async function POST(req: Request) {
  try {
    const parent = await requireVerifiedParentId(req);

    if ("error" in parent) {
      return parent.error;
    }

    const parsed = await parseJsonBody(req, enrollmentOrderSchema);

    if ("error" in parsed) {
      return parsed.error;
    }

    const input = parsed.data as CreateEnrollmentInput & { useWallet?: boolean; paymentMethod?: unknown };

    const { order, pricing } = await createEnrollmentOrder(
      parent.parentId,
      input,
      {
        useWallet: input.useWallet === true,
        paymentMethod: parsePaymentMethod(input.paymentMethod as string | undefined),
      },
    );

    return NextResponse.json({
      success: true,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: getRazorpayKeyId(),
      pricing,
    });
  } catch (error) {
    if (error instanceof EnrollmentError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }

    console.error("Parent enrollments/order POST error:", error);

    return NextResponse.json(
      { error: "Failed to start enrollment payment." },
      { status: 500 },
    );
  }
}
