import { NextResponse } from "next/server";

import { requireParentId } from "@/features/parent/server/auth";
import {
  deleteStudentForParent,
  getStudentById,
  StudentInputError,
  updateStudentForParent,
  type StudentPatchInput,
} from "@/features/parent/server/student.service";

/**
 * GET
 *
 * Fetch a single Student profile, scoped to the logged-in parent.
 * Returns 404 both when the id doesn't exist and when it belongs
 * to a different parent - never leaks which case it is.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ studentId: string }> },
) {
  try {
    const { studentId } = await params;

    const parent = await requireParentId(req);

    if ("error" in parent) {
      return parent.error;
    }

    const student = await getStudentById(parent.parentId, studentId);

    if (!student) {
      return NextResponse.json(
        { error: "Student profile not found." },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, student });
  } catch (error) {
    console.error("Parent student GET error:", error);

    return NextResponse.json(
      { error: "Failed to fetch student profile." },
      { status: 500 },
    );
  }
}

/**
 * PATCH
 *
 * Inline edit from the child profile: only the fields sent are changed.
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ studentId: string }> },
) {
  try {
    const { studentId } = await params;

    const parent = await requireParentId(req);

    if ("error" in parent) {
      return parent.error;
    }

    const input = (await req.json().catch(() => null)) as StudentPatchInput | null;

    if (!input || typeof input !== "object") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const student = await updateStudentForParent(parent.parentId, studentId, input);

    if (!student) {
      return NextResponse.json(
        { error: "Student profile not found." },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, student });
  } catch (error) {
    if (error instanceof StudentInputError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    console.error("Parent student PATCH error:", error);

    return NextResponse.json(
      { error: "Failed to update student profile." },
      { status: 500 },
    );
  }
}

/**
 * DELETE
 *
 * Removes a Student profile, scoped to the logged-in parent. Does
 * not touch anything else - Enrollment/ClassSession/etc. aren't
 * modeled yet, so there's nothing downstream to cascade to today.
 * Once Enrollment exists, revisit whether deleting a Student should
 * be blocked while an active enrollment exists for them.
 */
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ studentId: string }> },
) {
  try {
    const { studentId } = await params;

    const parent = await requireParentId(req);

    if ("error" in parent) {
      return parent.error;
    }

    const deleted = await deleteStudentForParent(parent.parentId, studentId);

    if (!deleted) {
      return NextResponse.json(
        { error: "Student profile not found." },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Parent student DELETE error:", error);

    return NextResponse.json(
      { error: "Failed to remove student profile." },
      { status: 500 },
    );
  }
}
