import { NextResponse } from "next/server";

import { requireVerifiedParentId } from "@/features/parent/server/verifiedAuth";
import {
  verifyDemoBookingPayment,
  DemoBookingError,
  type VerifyDemoBookingPaymentInput,
} from "@/features/parent/server/demoCoupon.service";
import { logActivity } from "@/features/shared/server/activityLog.service";
import { demoBookingVerifySchema } from "@/lib/schemas/payment";
import { parseJsonBody } from "@/lib/validation";

/**
 * POST
 *
 * Step 2 of the paid-demo flow. Re-verifies the Razorpay payment
 * server-side and only then creates the DemoBooking row — see
 * demoCoupon.service.ts.
 */
export async function POST(req: Request) {
  try {
    const parent = await requireVerifiedParentId(req);

    if ("error" in parent) {
      return parent.error;
    }

    const parsed = await parseJsonBody(req, demoBookingVerifySchema);

    if ("error" in parsed) {
      return parsed.error;
    }

    const input = parsed.data as VerifyDemoBookingPaymentInput;

    const result = await verifyDemoBookingPayment(parent.parentId, input);

    await logActivity({
      action: "PAYMENT_DEMO_BOOKING",
      actorRole: "PARENT",
      actorId: parent.parentId,
      description: `Demo booking payment received — ₹${result.booking.amount} (Booking ${result.booking.id}).`,
      metadata: {
        bookingId: result.booking.id,
        amount: Number(result.booking.amount),
        razorpayPaymentId: result.booking.razorpayPaymentId,
      },
    });

    return NextResponse.json({ success: true, ...result }, { status: 201 });
  } catch (error) {
    if (error instanceof DemoBookingError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }

    console.error("Parent demo-bookings/verify POST error:", error);

    return NextResponse.json(
      { error: "Failed to confirm demo payment." },
      { status: 500 },
    );
  }
}
