import { NextResponse } from "next/server";

import { requireParentId } from "@/features/parent/server/auth";
import { listHomeworkOverviewForParent } from "@/features/shared/server/homework.service";
import { displayName } from "@/features/shared/utils/displayName";

/** GET — all homework of this parent's children in one list. */
export async function GET(req: Request) {
  try {
    const parent = await requireParentId(req);
    if ("error" in parent) return parent.error;

    const rows = await listHomeworkOverviewForParent(parent.parentId);

    return NextResponse.json({
      success: true,
      homeworks: rows.map((hw) => ({
        id: hw.id,
        enrollmentId: hw.enrollmentId,
        enrollmentStatus: hw.enrollment.status,
        title: hw.title,
        dueDate: hw.dueDate ? hw.dueDate.toISOString() : null,
        studentId: hw.student.id,
        studentName: displayName(hw.student),
        courseId: hw.enrollment.course.id,
        courseName: hw.enrollment.course.courseTitle ?? hw.enrollment.course.subject ?? "Course",
        submissionStatus: hw.submission?.status ?? null,
      })),
    });
  } catch (error) {
    console.error("Parent homework overview error:", error);

    return NextResponse.json({ error: "Failed to load homework." }, { status: 500 });
  }
}
