import { NextResponse } from "next/server";
import { jwtDecode } from "jwt-decode";

import {
  clearChallengeCookie,
  setChallengeCookie,
  setSessionCookies,
} from "@/lib/authCookies";
import { findEmailByPhone } from "@/features/auth/server/accountPhone.service";
import { cognitoErrorResponse, loginWithPassword } from "@/lib/cognitoServer";
import { looksLikePhone, normalizePhone } from "@/lib/phone";
import { authRateLimit } from "@/lib/rateLimitDb";
import { loginSchema } from "@/lib/schemas/auth";
import { parseJsonBody } from "@/lib/validation";

/**
 * POST { identifier, password }   (`email` still accepted as the old name)
 *
 * `identifier` is an email address or the phone number linked to the account.
 * A phone number is looked up to the account's email, which is Cognito's
 * username; an unknown phone answers the same "Incorrect email or password"
 * as a wrong password, so numbers cannot be probed.
 *
 * Signs in with Cognito on the server (app client secret) and stores the
 * tokens in httpOnly cookies. Answers `{ success: true, role }`, or
 * `{ challenge: "NEW_PASSWORD_REQUIRED" }` for a staff login that still has a
 * temporary password (the pending challenge is kept in a short-lived httpOnly
 * cookie and finished by `/api/auth/new-password`).
 */
export async function POST(req: Request) {
  const parsed = await parseJsonBody(req, loginSchema);
  if ("error" in parsed) return parsed.error;
  const { identifier, password } = parsed.data;

  const limited = await authRateLimit(req, "login", identifier, { perIp: 30 });
  if (limited) return limited;

  try {
    let email = identifier;

    if (looksLikePhone(identifier)) {
      const phone = normalizePhone(identifier);
      const linkedEmail = phone ? await findEmailByPhone(phone) : null;
      if (!linkedEmail) {
        return NextResponse.json({ error: "Incorrect email or password." }, { status: 401 });
      }
      email = linkedEmail;
    }

    const result = await loginWithPassword(email, password);

    if (result.kind === "newPasswordRequired") {
      const res = NextResponse.json({ challenge: "NEW_PASSWORD_REQUIRED" });
      setChallengeCookie(
        res,
        Buffer.from(JSON.stringify({ username: result.username, session: result.session })).toString(
          "base64url",
        ),
      );
      return res;
    }

    const role = jwtDecode<{ "custom:role"?: string }>(result.tokens.idToken)["custom:role"];
    const res = NextResponse.json({ success: true, role: role ?? null });

    setSessionCookies(res, { ...result.tokens, role });
    clearChallengeCookie(res);

    return res;
  } catch (err) {
    return cognitoErrorResponse(err);
  }
}
