import { NextResponse } from "next/server";

import { requireParentId } from "@/features/parent/server/auth";
import {
  createParentLeave,
  listParentLeaves,
  ParentLeaveError,
} from "@/features/shared/server/parentLeave.service";

/** GET — every leave request this parent has raised, newest first. */
export async function GET(req: Request) {
  try {
    const parent = await requireParentId(req);
    if ("error" in parent) {
      return parent.error;
    }

    const leaves = await listParentLeaves(parent.parentId);

    return NextResponse.json({ success: true, leaves });
  } catch (error) {
    console.error("Parent leaves GET error:", error);

    return NextResponse.json({ error: "Failed to load leave." }, { status: 500 });
  }
}

/**
 * POST { studentId, startDate, endDate, reason }
 *
 * Raises a leave request for one child — PENDING until Admin approves or
 * rejects it. Classes move only once it is approved.
 */
export async function POST(req: Request) {
  try {
    const parent = await requireParentId(req);
    if ("error" in parent) {
      return parent.error;
    }

    const body = await req.json().catch(() => ({}));

    const result = await createParentLeave({
      parentId: parent.parentId,
      studentId: body?.studentId,
      startDate: body?.startDate,
      endDate: body?.endDate,
      reason: body?.reason,
    });

    return NextResponse.json({ success: true, ...result }, { status: 201 });
  } catch (error) {
    if (error instanceof ParentLeaveError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status },
      );
    }

    console.error("Parent leaves POST error:", error);

    return NextResponse.json({ error: "Failed to submit leave request." }, { status: 500 });
  }
}
