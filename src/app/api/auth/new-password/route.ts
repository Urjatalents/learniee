import { NextResponse } from "next/server";
import { jwtDecode } from "jwt-decode";

import {
  CHALLENGE_COOKIE,
  clearChallengeCookie,
  readCookie,
  setSessionCookies,
} from "@/lib/authCookies";
import { cognitoErrorResponse, completeNewPassword } from "@/lib/cognitoServer";
import { newPasswordSchema } from "@/lib/schemas/auth";
import { parseJsonBody } from "@/lib/validation";

/**
 * POST { newPassword }
 *
 * Second step of the first staff login (temporary password -> real password).
 * The challenge itself comes from the httpOnly cookie `/api/auth/login` set.
 */
export async function POST(req: Request) {
  const parsed = await parseJsonBody(req, newPasswordSchema);
  if ("error" in parsed) return parsed.error;
  const { newPassword } = parsed.data;

  let challenge: { username?: string; session?: string } | null = null;

  try {
    const raw = readCookie(req, CHALLENGE_COOKIE);
    challenge = raw ? JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) : null;
  } catch {
    challenge = null;
  }

  if (!challenge?.username || !challenge.session) {
    return NextResponse.json(
      { error: "Session expired. Please log in again." },
      { status: 401 },
    );
  }

  try {
    const tokens = await completeNewPassword({
      username: challenge.username,
      session: challenge.session,
      newPassword,
    });

    const role = jwtDecode<{ "custom:role"?: string }>(tokens.idToken)["custom:role"];
    const res = NextResponse.json({ success: true, role: role ?? null });

    setSessionCookies(res, { ...tokens, role });
    clearChallengeCookie(res);

    return res;
  } catch (err) {
    return cognitoErrorResponse(err);
  }
}
