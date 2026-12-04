import { NextResponse } from "next/server";

import {
  attachCognitoSub,
  EmailTakenError,
  PhoneTakenError,
  releasePhoneForEmail,
  reservePhone,
} from "@/features/auth/server/accountPhone.service";
import { cognitoErrorResponse, signUpUser } from "@/lib/cognitoServer";
import { checkVerifiedToken } from "@/lib/otp";
import { isIndianPhone, normalizePhone, SIGNUP_PHONE_OTP_PURPOSE } from "@/lib/phone";

/**
 * POST { email, password, firstName, lastName, phone, role, phoneVerifiedToken? }
 *
 * Self-registration for Parents and Teachers. An Indian (+91) phone number
 * must first be proven with the SMS OTP (`/api/auth/phone-otp/*`), and the
 * number is then linked to this account for good: no other account can use
 * it. Cognito then emails a verification code (confirmed via
 * `/api/auth/confirm`).
 *
 * `role` is whitelisted HERE, on the server. Staff roles (admin / accounts /
 * hr / it) can only be created by an Admin through `cognitoAdmin.ts`.
 */
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_RULES = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
const SELF_SIGNUP_ROLES = new Set(["parent", "teacher"]);

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);

  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const firstName = typeof body?.firstName === "string" ? body.firstName.trim() : "";
  const lastName = typeof body?.lastName === "string" ? body.lastName.trim() : "";
  const phone = typeof body?.phone === "string" ? normalizePhone(body.phone) : null;
  const phoneVerifiedToken =
    typeof body?.phoneVerifiedToken === "string" ? body.phoneVerifiedToken : "";
  const role = typeof body?.role === "string" ? body.role : "";

  if (!firstName || !lastName) {
    return NextResponse.json({ error: "First and last name are required." }, { status: 400 });
  }

  if (!EMAIL_REGEX.test(email)) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  if (!phone) {
    return NextResponse.json({ error: "Enter a valid phone number." }, { status: 400 });
  }

  if (!PASSWORD_RULES.test(password)) {
    return NextResponse.json(
      {
        error:
          "Password must be at least 8 characters with an uppercase letter, a lowercase letter and a number.",
      },
      { status: 400 },
    );
  }

  if (!SELF_SIGNUP_ROLES.has(role)) {
    return NextResponse.json({ error: "Invalid account type." }, { status: 400 });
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

  try {
    await reservePhone({ phone, email, role, verified: needsSmsOtp });
  } catch (err) {
    if (err instanceof PhoneTakenError || err instanceof EmailTakenError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    console.error("Phone reservation failed:", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }

  try {
    const { userSub } = await signUpUser({
      email,
      password,
      attributes: {
        given_name: firstName,
        family_name: lastName,
        phone_number: phone,
        "custom:role": role,
      },
    });

    if (userSub) {
      await attachCognitoSub(email, userSub).catch((e) =>
        console.error("Could not store the Cognito sub on AccountPhone:", e),
      );
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    // Cognito refused (email exists, weak password...): free the number again.
    await releasePhoneForEmail(email).catch((e) =>
      console.error("Could not release the phone reservation:", e),
    );
    return cognitoErrorResponse(err);
  }
}
