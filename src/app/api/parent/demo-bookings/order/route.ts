import { parsePaymentMethod } from "@/lib/transactionCharges";
import { NextResponse } from "next/server";

import { requireVerifiedParentId } from "@/features/parent/server/verifiedAuth";
import { getRazorpayKeyId } from "@/lib/razorpay";
import {
  createDemoBookingOrder,
  DemoBookingError,
  type CreateDemoBookingInput,
} from "@/features/parent/server/demoCoupon.service";
import { demoBookingOrderSchema } from "@/lib/schemas/payment";
import { parseJsonBody } from "@/lib/validation";

/**
 * POST
 *
 * Step 1 of the paid-demo flow — only reachable once the account's
 * 2 free demos are used up (06-OPEN-DECISIONS.md #26). Creates a
 * Razorpay Order for the flat ₹100 fee; writes nothing to the DB.
 */
export async function POST(req: Request) {
  try {
    const parent = await requireVerifiedParentId(req);

    if ("error" in parent) {
      return parent.error;
    }

    const parsed = await parseJsonBody(req, demoBookingOrderSchema);

    if ("error" in parsed) {
      return parsed.error;
    }

    const input = parsed.data as CreateDemoBookingInput & { paymentMethod?: unknown };

    const { order, amount, pricing } = await createDemoBookingOrder(
      parent.parentId,
      input,
      parsePaymentMethod(input.paymentMethod as string | undefined),
    );

    return NextResponse.json({
      success: true,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: getRazorpayKeyId(),
      amountRupees: amount,
      pricing,
    });
  } catch (error) {
    if (error instanceof DemoBookingError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }

    console.error("Parent demo-bookings/order POST error:", error);

    return NextResponse.json(
      { error: "Failed to start demo payment." },
      { status: 500 },
    );
  }
}
