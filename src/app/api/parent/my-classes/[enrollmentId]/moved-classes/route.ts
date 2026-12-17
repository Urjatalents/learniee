import { NextResponse } from "next/server";

import { requireParentId } from "@/features/parent/server/auth";
import { getMovedClasses } from "@/features/parent/server/movedClasses.service";

/** GET — leave-held classes of one enrollment and the dates/times they can move to. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ enrollmentId: string }> },
) {
  try {
    const { enrollmentId } = await params;

    const parent = await requireParentId(req);
    if ("error" in parent) return parent.error;

    const moved = await getMovedClasses(enrollmentId, parent.parentId);

    return NextResponse.json({ success: true, moved });
  } catch (error) {
    console.error("Parent moved classes GET error:", error);

    return NextResponse.json({ error: "Failed to load the moved classes." }, { status: 500 });
  }
}
