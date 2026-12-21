import { NextResponse } from "next/server";

import { cognitoErrorResponse, resendSignUpCode } from "@/lib/cognitoServer";
import { authRateLimit } from "@/lib/rateLimitDb";
import { resendCodeSchema } from "@/lib/schemas/auth";
import { parseJsonBody } from "@/lib/validation";

/** POST { email } - sends a new sign-up verification code. */
export async function POST(req: Request) {
  const parsed = await parseJsonBody(req, resendCodeSchema);
  if ("error" in parsed) return parsed.error;
  const { email } = parsed.data;

  const limited = await authRateLimit(req, "resend-code", email, { perIp: 10 });
  if (limited) return limited;

  try {
    await resendSignUpCode(email);
    return NextResponse.json({ success: true });
  } catch (err) {
    return cognitoErrorResponse(err);
  }
}
