import { NextResponse } from "next/server";

import {
  availabilityErrors,
  availabilityMessage,
  checkSignupAvailability,
} from "@/features/auth/server/signupAvailability.service";
import { normalizePhone } from "@/lib/phone";
import { allowRequest, clientIp } from "@/lib/rateLimit";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * POST { email, phone } - is this email AND phone free for a new account?
 * Called first on the sign-up form, before any OTP is sent. Nothing is
 * saved or reserved. Answers `{ available: true }` or 409 with
 * `{ error, fieldErrors: { email?, phone? } }` naming everything that is taken.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const phone = typeof body?.phone === "string" ? normalizePhone(body.phone) : null;

  if (!EMAIL_REGEX.test(email)) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }
  if (!phone) {
    return NextResponse.json({ error: "Enter a valid phone number." }, { status: 400 });
  }

  if (!allowRequest(`check-availability:ip:${clientIp(req)}`, 30, 10 * 60_000)) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a few minutes and try again." },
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
    return NextResponse.json({ available: true });
  } catch (err) {
    console.error("[check-availability] failed", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
