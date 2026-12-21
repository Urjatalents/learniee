import { NextResponse } from "next/server";

import {
  availabilityErrors,
  availabilityMessage,
  checkSignupAvailability,
} from "@/features/auth/server/signupAvailability.service";
import { adminDeleteCognitoUser } from "@/lib/cognitoAdmin";
import { cognitoErrorResponse, signUpUser } from "@/lib/cognitoServer";
import { checkVerifiedToken } from "@/lib/otp";
import { isIndianPhone, normalizePhone, SIGNUP_PHONE_OTP_PURPOSE } from "@/lib/phone";
import { authRateLimit } from "@/lib/rateLimitDb";
import { signupSchema } from "@/lib/schemas/auth";
import { parseJsonBody } from "@/lib/validation";

/**
 * POST { email, password, firstName, lastName, phone, role, phoneVerifiedToken? }
 *
 * Self-registration for Parents and Teachers. An Indian (+91) phone number
 * must first be proven with the SMS OTP (`/api/auth/phone-otp/*`), and the
 * number is linked to the account only once the email code is accepted
 * (`/api/auth/confirm`). Nothing is reserved before that: an unfinished
 * sign-up never blocks an email or phone, and its leftover unconfirmed
 * Cognito user is simply replaced by the next attempt.
 *
 * `role` is whitelisted HERE, on the server. Staff roles (admin / accounts /
 * hr / it) can only be created by an Admin through `cognitoAdmin.ts`.
 */

export async function POST(req: Request) {
  const parsed = await parseJsonBody(req, signupSchema);
  if ("error" in parsed) return parsed.error;
  const { email, password, firstName, lastName, phoneVerifiedToken, role } = parsed.data;
  const phone = normalizePhone(parsed.data.phone);

  if (!phone) {
    return NextResponse.json({ error: "Enter a valid phone number." }, { status: 400 });
  }

  // Indian numbers need the SMS OTP; other countries cannot be texted by
  // Fast2SMS, so they are linked (still unique) but marked unverified.
  const needsSmsOtp = isIndianPhone(phone);
  if (needsSmsOtp && !checkVerifiedToken(phoneVerifiedToken, phone, SIGNUP_PHONE_OTP_PURPOSE)) {
    return NextResponse.json(
      { error: "Please verify your phone number with the OTP first." },
      { status: 400 },
    );
  }

  const limited = await authRateLimit(req, "signup", email, { perIp: 10 });
  if (limited) return limited;

  try {
    // Email AND phone are checked together; both problems are reported at once.
    const availability = await checkSignupAvailability(email, phone);
    const fieldErrors = availabilityErrors(availability);
    if (fieldErrors) {
      return NextResponse.json(
        { error: availabilityMessage(fieldErrors), fieldErrors },
        { status: 409 },
      );
    }

    // An abandoned, unconfirmed sign-up with this email: replace it.
    if (availability.emailUnconfirmed) {
      await adminDeleteCognitoUser(email);
    }

    await signUpUser({
      email,
      password,
      attributes: {
        given_name: firstName,
        family_name: lastName,
        phone_number: phone,
        "custom:role": role,
      },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return cognitoErrorResponse(err);
  }
}
