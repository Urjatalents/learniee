import { NextResponse } from "next/server";

import { actorFromTokenPayload, logActivity } from "@/features/shared/server/activityLog.service";
import { ParentLeaveError, respondToParentLeave } from "@/features/shared/server/parentLeave.service";
import { requireVerifiedAdminAuth } from "@/lib/verifiedAdminAuth";

/**
 * PATCH { action: "APPROVE" | "REJECT", adminNote?, override? }
 *
 * Approving moves the child's classes, and is refused (409, code NEEDS_OVERRIDE)
 * while a class can't fit in its 45-day window, unless `override: true`.
 * Admin has the only say — terminal either way.
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ leaveId: string }> },
) {
  try {
    const { leaveId } = await params;

    if (!leaveId) {
      return NextResponse.json({ error: "Leave request ID is required." }, { status: 400 });
    }

    const auth = await requireVerifiedAdminAuth(req);

    if ("error" in auth) {
      return auth.error;
    }

    const body = await req.json().catch(() => ({}));
    const action = body?.action;

    if (action !== "APPROVE" && action !== "REJECT") {
      return NextResponse.json({ error: "action must be APPROVE or REJECT." }, { status: 400 });
    }

    const request = await respondToParentLeave({
      leaveId,
      decision: action,
      adminNote: typeof body?.adminNote === "string" ? body.adminNote : null,
      override: body?.override === true,
    });

    const studentName = request.student.visibleName?.trim() || request.student.firstName;

    await logActivity({
      action: action === "APPROVE" ? "LEAVE_REQUEST_APPROVED" : "LEAVE_REQUEST_REJECTED",
      actorRole: "ADMIN",
      ...actorFromTokenPayload(auth.payload),
      description: `Student leave request ${action === "APPROVE" ? "approved" : "rejected"} for ${studentName}${request.overrideUsed ? " (Admin override)" : ""}.`,
      metadata: {
        parentLeaveId: request.id,
        parentId: request.parentId,
        studentId: request.studentId,
        override: request.overrideUsed,
      },
    });

    return NextResponse.json({ success: true, request });
  } catch (error) {
    if (error instanceof ParentLeaveError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }

    console.error("Admin parent-leave PATCH error:", error);

    return NextResponse.json({ error: "Failed to update this leave request." }, { status: 500 });
  }
}
