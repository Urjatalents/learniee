import { NextResponse } from "next/server";

import { ACCESS_TOKEN_COOKIE, readCookie } from "@/lib/authCookies";
import { requireVerifiedCognitoAuth } from "@/lib/verifiedCognitoAuth";
import { changeUserPassword, cognitoErrorResponse } from "@/lib/cognitoServer";
import { changePasswordSchema } from "@/lib/schemas/auth";
import { parseJsonBody } from "@/lib/validation";

/**
 * POST { currentPassword, newPassword }
 *
 * Password change for the logged-in user (Parent / Teacher settings). Needs a
 * valid session (verified ID token) plus the access token cookie Cognito
 * wants for this call; proxy renews both when they have expired.
 */

export async function POST(req: Request) {
  const auth = await requireVerifiedCognitoAuth(req);

  if ("error" in auth) {
    return auth.error;
  }

  const accessToken = readCookie(req, ACCESS_TOKEN_COOKIE);

  if (!accessToken) {
    return NextResponse.json(
      { error: "Your session has expired. Please log out and log back in." },
      { status: 401 },
    );
  }

  const parsed = await parseJsonBody(req, changePasswordSchema);
  if ("error" in parsed) return parsed.error;
  const { currentPassword, newPassword } = parsed.data;

  try {
    await changeUserPassword({ accessToken, currentPassword, newPassword });
    return NextResponse.json({ success: true });
  } catch (err) {
    // Wrong current password surfaces as NotAuthorizedException; say so plainly
    // instead of the generic login wording.
    if (err instanceof Error && err.name === "NotAuthorizedException") {
      return NextResponse.json({ error: "Your current password is incorrect." }, { status: 400 });
    }

    return cognitoErrorResponse(err);
  }
}
