import { NextResponse } from "next/server";

import {
  PhoneTakenError,
  releasePhoneForAccountEmail,
  reservePhone,
} from "@/features/auth/server/accountPhone.service";
import { isPhoneHeld } from "@/features/auth/server/signupAvailability.service";
import { getCognitoUserInfo } from "@/lib/cognitoAdmin";
import { cognitoErrorResponse, confirmSignUpUser } from "@/lib/cognitoServer";
import { isIndianPhone, PHONE_E164 } from "@/lib/phone";

/**
 * POST { email, code } - confirms the email with the code Cognito sent at
 * sign-up. This is the moment the account is complete, so this is where its
 * phone number is linked (unique across all accounts). Indian numbers were
 * already proven by the SMS OTP at sign-up, so they are linked as verified.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const code = typeof body?.code === "string" ? body.code.trim() : "";

  if (!email || !code) {
    return NextResponse.json({ error: "Email and code are required." }, { status: 400 });
  }

  try {
    const info = await getCognitoUserInfo(email);
    const phone = info?.phone && PHONE_E164.test(info.phone) ? info.phone : null;

    // Someone else finished with this number first: stop before confirming.
    if (phone && (await isPhoneHeld(phone, email))) {
      return NextResponse.json(
        {
          error:
            "This phone number was linked to another account in the meantime. Please sign up again with a different number.",
          fieldErrors: { phone: "This phone number is already linked to another account." },
        },
        { status: 409 },
      );
    }

    await confirmSignUpUser(email, code);

    // This account is brand new, so any link already stored for its email is a
    // leftover of an older, deleted account. It would block the new link and
    // let the old number log in to this account.
    await releasePhoneForAccountEmail(email).catch((err) =>
      console.error("Could not remove an old phone link for this email:", err),
    );

    if (phone) {
      try {
        await reservePhone({
          phone,
          email,
          role: info?.role ?? "parent",
          verified: isIndianPhone(phone),
          cognitoSub: info?.sub ?? null,
          confirmed: true,
        });
      } catch (err) {
        // The account is confirmed; only the phone link failed (a race with
        // another sign-up). Never fail the confirmation over it.
        console.error(
          err instanceof PhoneTakenError
            ? "Phone was linked elsewhere during confirmation:"
            : "Could not link the phone number:",
          err,
        );
      }
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return cognitoErrorResponse(err);
  }
}
