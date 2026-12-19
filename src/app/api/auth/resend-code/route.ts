import { NextResponse } from "next/server";

import { cognitoErrorResponse, resendSignUpCode } from "@/lib/cognitoServer";
import { authRateLimit } from "@/lib/rateLimitDb";

/** POST { email } - sends a new sign-up verification code. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim() : "";

  if (!email) {
    return NextResponse.json({ error: "Email is required." }, { status: 400 });
  }

  const limited = await authRateLimit(req, "resend-code", email, { perIp: 10 });
  if (limited) return limited;

  try {
    await resendSignUpCode(email);
    return NextResponse.json({ success: true });
  } catch (err) {
    return cognitoErrorResponse(err);
  }
}
