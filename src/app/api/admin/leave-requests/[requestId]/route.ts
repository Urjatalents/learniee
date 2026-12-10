import { NextResponse } from "next/server";

import { requireVerifiedAdminAuth } from "@/lib/verifiedAdminAuth";
import {
  respondToLeaveRequest,
  LeaveRequestError,
} from "@/features/shared/server/leaveRequest.service";
import { logActivity, actorFromTokenPayload } from "@/features/shared/server/activityLog.service";

/**
 * PATCH { action: "APPROVE" | "REJECT", adminNote?, override? }
 *
 * Approving is refused (409, code NEEDS_OVERRIDE) while a class inside the
 * leave can't fit in its 45-day window, unless `override: true`.
 *
 * Admin has the only say on a leave request — terminal either way,
 * no bounce-back to the Teacher.
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ requestId: string }> },
) {
  try {
    const { requestId } = await params;

    if (!requestId) {
      return NextResponse.json(
        { error: "Leave request ID is required." },
        { status: 400 },
      );
    }

    const auth = await requireVerifiedAdminAuth(req);

    if ("error" in auth) {
      return auth.error;
    }

    const body = await req.json().catch(() => ({}));
    const { action } = body;

    if (action !== "APPROVE" && action !== "REJECT") {
      return NextResponse.json(
        { error: "action must be APPROVE or REJECT." },
        { status: 400 },
      );
    }

    const request = await respondToLeaveRequest({
      requestId,
      decision: action,
      adminNote: body?.adminNote,
      override: body?.override === true,
    });

    const teacherName =
      request.teacher.visibleName || `${request.teacher.firstName} ${request.teacher.lastName}`.trim();

    await logActivity({
      action: action === "APPROVE" ? "LEAVE_REQUEST_APPROVED" : "LEAVE_REQUEST_REJECTED",
      actorRole: "ADMIN",
      ...actorFromTokenPayload(auth.payload),
      description: `Leave request ${action === "APPROVE" ? "approved" : "rejected"} for ${teacherName}${request.overrideUsed ? " (Admin override)" : ""}.`,
      metadata: {
        leaveRequestId: request.id,
        teacherId: request.teacherId,
        override: request.overrideUsed,
      },
    });

    return NextResponse.json({ success: true, request });
  } catch (error) {
    if (error instanceof LeaveRequestError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status },
      );
    }

    console.error("Admin leave-request PATCH error:", error);

    return NextResponse.json(
      { error: "Failed to update this leave request." },
      { status: 500 },
    );
  }
}
