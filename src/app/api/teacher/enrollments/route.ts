import { NextResponse } from "next/server";

import { requireTeacherId } from "@/features/teacher/server/auth";
import { getStudentPhotoUrls } from "@/features/shared/server/studentPhoto.service";
import { getEnrollmentsForTeacher } from "@/features/shared/server/enrollmentApproval.service";

/**
 * GET
 *
 * Enrollments in this Teacher's review queue — PENDING_TEACHER_APPROVAL
 * (needs action), PENDING_PARENT_RECONFIRMATION (Teacher already
 * revised, waiting on the Parent), and PENDING_ADMIN_APPROVAL
 * (Teacher already approved, forwarded to Admin — shown read-only
 * so the Teacher can see it's moved on) — plus ACTIVE enrollments,
 * so the Teacher can track/mark cycle progress on ones already
 * approved.
 */
export async function GET(req: Request) {
  try {
    const teacher = await requireTeacherId(req);

    if ("error" in teacher) {
      return teacher.error;
    }

    const enrollments = await getEnrollmentsForTeacher(teacher.teacherId);

    // Photos only for this teacher's own students (ids come from their enrollments).
    const photos = await getStudentPhotoUrls(enrollments.map((e) => e.student.id));

    return NextResponse.json({
      success: true,
      enrollments: enrollments.map((e) => ({
        ...e,
        student: { ...e.student, photoUrl: photos.get(e.student.id) ?? null },
      })),
    });
  } catch (error) {
    console.error("Teacher enrollments GET error:", error);

    return NextResponse.json(
      { error: "Failed to fetch enrollments." },
      { status: 500 },
    );
  }
}
