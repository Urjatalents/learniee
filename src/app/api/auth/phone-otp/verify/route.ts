import { NextResponse } from "next/server";

import { verifyOtpChallenge } from "@/lib/otp";
import { allowRequest, clientIp } from "@/lib/rateLimit";

/**
 * POST { challengeToken, code } - checks the SMS code. Answers
 * `{ verifiedToken }`, which `/api/auth/signup` requires before it creates
 * the account (valid for 15 minutes).
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const challengeToken = typeof body?.challengeToken === "string" ? body.challengeToken : "";
  const code = typeof body?.code === "string" ? body.code.trim() : "";

  if (!challengeToken || !code) {
    return NextResponse.json({ error: "Enter the code we texted you." }, { status: 400 });
  }

  // A 6-digit code can be guessed, so limit tries per code and per visitor.
  if (
    !allowRequest(`otp-verify:token:${challengeToken}`, 5, 10 * 60_000) ||
    !allowRequest(`otp-verify:ip:${clientIp(req)}`, 30, 10 * 60_000)
  ) {
    return NextResponse.json(
      { error: "Too many attempts. Request a new code and try again." },
      { status: 429 },
    );
  }

  const result = verifyOtpChallenge(challengeToken, code);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({ verifiedToken: result.verifiedToken });
}
