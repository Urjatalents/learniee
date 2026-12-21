import { NextResponse } from "next/server";

import { cognitoErrorResponse, startForgotPassword } from "@/lib/cognitoServer";
import { authRateLimit } from "@/lib/rateLimitDb";
import { forgotPasswordSchema } from "@/lib/schemas/auth";
import { parseJsonBody } from "@/lib/validation";

/** POST { email } - Cognito emails a password-reset code. */
export async function POST(req: Request) {
  const parsed = await parseJsonBody(req, forgotPasswordSchema);
  if ("error" in parsed) return parsed.error;
  const { email } = parsed.data;

  const limited = await authRateLimit(req, "forgot-password", email, { perIp: 10 });
  if (limited) return limited;

  try {
    await startForgotPassword(email);
    return NextResponse.json({ success: true });
  } catch (err) {
    return cognitoErrorResponse(err);
  }
}
