import { NextResponse } from "next/server";

import { isPhoneTaken } from "@/features/auth/server/accountPhone.service";
import { sendOtpSms } from "@/lib/fast2sms";
import { generateOtpCode, signOtpChallenge } from "@/lib/otp";
import { isIndianPhone, normalizePhone, SIGNUP_PHONE_OTP_PURPOSE } from "@/lib/phone";
import { allowRequest, clientIp } from "@/lib/rateLimit";

/**
 * POST { phone } - texts a 6-digit code (Fast2SMS) to a phone number that is
 * not yet linked to any account. Answers `{ challengeToken }`; the code
 * itself is never returned. Indian (+91) numbers only - Fast2SMS cannot
 * reach other countries.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const phone = typeof body?.phone === "string" ? normalizePhone(body.phone) : null;

  if (!phone) {
    return NextResponse.json({ error: "Enter a valid phone number." }, { status: 400 });
  }
  if (!isIndianPhone(phone)) {
    return NextResponse.json(
      { error: "SMS verification is only available for Indian (+91) numbers." },
      { status: 400 },
    );
  }

  // SMS costs money: one text per number per minute, and a cap per visitor.
  if (
    !allowRequest(`otp-send:phone:${phone}`, 1, 60_000) ||
    !allowRequest(`otp-send:ip:${clientIp(req)}`, 10, 60 * 60_000)
  ) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a minute and try again." },
      { status: 429 },
    );
  }

  try {
    if (await isPhoneTaken(phone)) {
      return NextResponse.json(
        { error: "This phone number is already linked to another account." },
        { status: 409 },
      );
    }

    const code = generateOtpCode();
    const challengeToken = signOtpChallenge(phone, SIGNUP_PHONE_OTP_PURPOSE, code);
    await sendOtpSms(phone, code);

    return NextResponse.json({ challengeToken });
  } catch (err) {
    console.error("[phone-otp/send] failed", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not send the OTP." },
      { status: 502 },
    );
  }
}
