import { NextResponse } from "next/server";

import { requireParentId } from "@/features/parent/server/auth";
import { cancelParentLeave, ParentLeaveError } from "@/features/shared/server/parentLeave.service";

/**
 * PATCH { action: "cancel" }
 *
 * Withdraws a leave request the Parent raised, while it's still PENDING.
 * Approve/reject is Admin-only, via `/api/admin/parent-leaves/[leaveId]`.
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ leaveId: string }> },
) {
  try {
    const { leaveId } = await params;

    const parent = await requireParentId(req);
    if ("error" in parent) {
      return parent.error;
    }

    const body = await req.json().catch(() => ({}));

    if (body?.action !== "cancel") {
      return NextResponse.json({ error: 'action must be "cancel".' }, { status: 400 });
    }

    const leave = await cancelParentLeave({ leaveId, parentId: parent.parentId });

    return NextResponse.json({ success: true, leave });
  } catch (error) {
    if (error instanceof ParentLeaveError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    console.error("Parent leave PATCH error:", error);

    return NextResponse.json({ error: "Failed to update this leave request." }, { status: 500 });
  }
}
