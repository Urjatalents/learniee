import { NextResponse } from "next/server";

import { requireVerifiedAdminAuth } from "@/lib/verifiedAdminAuth";
import { listParentStrikes } from "@/features/shared/server/parentStrike.service";

/** GET — parent strikes (Patch 6B), newest first, for Admin. */
export async function GET(req: Request) {
  try {
    const auth = await requireVerifiedAdminAuth(req);

    if ("error" in auth) {
      return auth.error;
    }

    return NextResponse.json({ success: true, strikes: await listParentStrikes() });
  } catch (error) {
    console.error("Admin parent strikes error:", error);

    return NextResponse.json({ error: "Failed to fetch parent strikes" }, { status: 500 });
  }
}
