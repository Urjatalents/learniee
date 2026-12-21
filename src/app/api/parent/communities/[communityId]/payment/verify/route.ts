import { NextResponse } from "next/server";

import { verifyCommunityPayment } from "@/features/community/server/communityPayment.service";
import { runParentCommunityRoute } from "@/features/community/server/parentRoute";
import { communityVerifySchema } from "@/lib/schemas/payment";
import { parseJsonBody } from "@/lib/validation";

/**
 * POST — step 2 of paying to join a paid community. Re-verifies the checkout
 * signature, re-fetches the order from Razorpay, then records the payment,
 * joins the Parent and writes the invoice. Safe to call twice for one order.
 *
 * Body: { razorpayOrderId, razorpayPaymentId, razorpaySignature }
 */
export async function POST(req: Request, { params }: { params: Promise<{ communityId: string }> }) {
  return runParentCommunityRoute(
    req,
    "Parent community payment verify error",
    "Payment succeeded but we couldn't add you to the community. Contact support with your payment ID.",
    async (parentId) => {
      const { communityId } = await params;
      const parsed = await parseJsonBody(req, communityVerifySchema);
      if ("error" in parsed) return parsed.error;
      const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = parsed.data;

      const payment = await verifyCommunityPayment(communityId, parentId, {
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature,
      });

      return NextResponse.json({ success: true, paymentId: payment.id }, { status: 201 });
    },
  );
}
