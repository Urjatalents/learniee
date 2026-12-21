import { NextResponse } from "next/server";

import { cognitoErrorResponse, finishForgotPassword } from "@/lib/cognitoServer";
import { resetPasswordSchema } from "@/lib/schemas/auth";
import { parseJsonBody } from "@/lib/validation";

/** POST { email, code, newPassword } - completes the forgot-password flow. */

export async function POST(req: Request) {
  const parsed = await parseJsonBody(req, resetPasswordSchema);
  if ("error" in parsed) return parsed.error;
  const { email, code, newPassword } = parsed.data;

  try {
    await finishForgotPassword({ email, code, newPassword });
    return NextResponse.json({ success: true });
  } catch (err) {
    return cognitoErrorResponse(err);
  }
}
