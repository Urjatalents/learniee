import { NextResponse } from "next/server";

import { requireVerifiedAdminAuth } from "@/lib/verifiedAdminAuth";
import { listParentLeavesForAdmin } from "@/features/shared/server/parentLeave.service";

/** GET — every parent leave request, newest first (pending + resolved). */
export async function GET(req: Request) {
  try {
    const auth = await requireVerifiedAdminAuth(req);

    if ("error" in auth) {
      return auth.error;
    }

    const requests = await listParentLeavesForAdmin();

    return NextResponse.json({ success: true, requests });
  } catch (error) {
    console.error("Admin parent-leaves GET error:", error);

    return NextResponse.json({ error: "Failed to fetch parent leave requests." }, { status: 500 });
  }
}
