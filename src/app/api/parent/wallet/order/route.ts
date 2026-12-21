import { parsePaymentMethod } from "@/lib/transactionCharges";
import { NextResponse } from "next/server";

import { requireVerifiedParentId } from "@/features/parent/server/verifiedAuth";
import { getRazorpayKeyId } from "@/lib/razorpay";
import { createWalletTopupOrder, WalletError } from "@/features/shared/server/wallet.service";
import { walletOrderSchema } from "@/lib/schemas/payment";
import { parseJsonBody } from "@/lib/validation";

/**
 * POST
 *
 * Step 1 of the wallet top-up flow. Creates a Razorpay Order for the
 * amount the parent chose — writes nothing to the DB. The client
 * opens Razorpay Checkout against the returned order, then calls
 * `/api/parent/wallet/verify` with the checkout result.
 *
 * Signature-verified auth (requireVerifiedParentId) — same guard as
 * the Enrollment/DemoBooking order routes, since a forged token here
 * would mean a real charge attributed to the wrong parent.
 */
export async function POST(req: Request) {
  try {
    const parent = await requireVerifiedParentId(req);

    if ("error" in parent) {
      return parent.error;
    }

    const parsed = await parseJsonBody(req, walletOrderSchema);

    if ("error" in parsed) {
      return parsed.error;
    }

    const { amount } = parsed.data;

    const { order, pricing, transactionCharge } = await createWalletTopupOrder(
      parent.parentId,
      amount,
      parsePaymentMethod(parsed.data.paymentMethod as string | undefined),
    );

    return NextResponse.json({
      success: true,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      // What the Wallet is credited vs what the card is charged — the
      // difference is GST + any UPI transaction charge + the international surcharge.
      creditAmount: amount,
      surchargeAmount: pricing.surchargeAmount,
      gstAmount: pricing.gstAmount,
      transactionCharge,
      keyId: getRazorpayKeyId(),
    });
  } catch (error) {
    if (error instanceof WalletError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    console.error("Parent wallet/order POST error:", error);

    return NextResponse.json(
      { error: "Failed to start your wallet top-up." },
      { status: 500 },
    );
  }
}
