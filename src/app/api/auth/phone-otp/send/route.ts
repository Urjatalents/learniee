import { NextResponse } from "next/server";

import {
  availabilityErrors,
  availabilityMessage,
  checkSignupAvailability,
} from "@/features/auth/server/signupAvailability.service";
import { sendOtpSms } from "@/lib/fast2sms";
import { generateOtpCode, signOtpChallenge } from "@/lib/otp";
import { isIndianPhone, normalizePhone, SIGNUP_PHONE_OTP_PURPOSE } from "@/lib/phone";
import { allowRequest, clientIp } from "@/lib/rateLimit";

/**
 * POST { phone, email } - texts a 6-digit code (Fast2SMS), but only if neither
 * the phone nor the email already belongs to an account. Answers `{ challengeToken }`; the code
 * itself is never returned. Indian (+91) numbers only - Fast2SMS cannot
 * reach other countries.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const phone = typeof body?.phone === "string" ? normalizePhone(body.phone) : null;
  const email = typeof body?.email === "string" ? body.email.trim() : "";

  if (!email) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }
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
    const fieldErrors = availabilityErrors(await checkSignupAvailability(email, phone));
    if (fieldErrors) {
      return NextResponse.json(
        { error: availabilityMessage(fieldErrors), fieldErrors },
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
