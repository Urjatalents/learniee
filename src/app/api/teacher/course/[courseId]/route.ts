import { NextResponse } from "next/server";

import { requireTeacherId } from "@/features/teacher/server/auth";
import {
  TeacherCourseDeleteError,
  deleteOwnCourse,
} from "@/features/courses/server/teacherCourseDelete.service";

/**
 * DELETE /api/teacher/course/[courseId]
 *
 * Delete one of the logged-in teacher's own courses.
 */
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  try {
    const teacher = await requireTeacherId(req);

    if ("error" in teacher) return teacher.error;

    const { courseId } = await params;

    await deleteOwnCourse({ teacherId: teacher.teacherId, courseId });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof TeacherCourseDeleteError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    console.error("Teacher course DELETE error:", error);

    return NextResponse.json({ error: "Failed to delete course." }, { status: 500 });
  }
}
