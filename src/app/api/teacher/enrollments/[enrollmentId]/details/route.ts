import { NextResponse } from "next/server";

import { requireTeacherId } from "@/features/teacher/server/auth";
import { getTeacherEnrollmentDetails } from "@/features/teacher/server/enrollmentDetails.service";

/** GET — exact class dates and child details for one of this Teacher's enrollments. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ enrollmentId: string }> },
) {
  try {
    const teacher = await requireTeacherId(req);

    if ("error" in teacher) {
      return teacher.error;
    }

    const { enrollmentId } = await params;
    const details = await getTeacherEnrollmentDetails(enrollmentId, teacher.teacherId);

    if (!details) {
      return NextResponse.json({ error: "Enrollment not found." }, { status: 404 });
    }

    return NextResponse.json({ success: true, details });
  } catch (error) {
    console.error("Teacher enrollment details GET error:", error);

    return NextResponse.json({ error: "Failed to load the details." }, { status: 500 });
  }
}
