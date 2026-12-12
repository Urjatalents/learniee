import { NextResponse } from "next/server";

import { requireTeacherId } from "@/features/teacher/server/auth";
import { getAllApprovedCourses } from "@/features/courses/server/allCourses.service";

/**
 * GET
 *
 * Every APPROVED course on the platform, read-only, for approved Teachers.
 */
export async function GET(req: Request) {
  try {
    const teacher = await requireTeacherId(req);

    if ("error" in teacher) {
      return teacher.error;
    }

    const courses = await getAllApprovedCourses(teacher.teacherId);

    return NextResponse.json({ success: true, courses });
  } catch (error) {
    console.error("Teacher all-courses GET error:", error);

    return NextResponse.json({ error: "Failed to fetch courses." }, { status: 500 });
  }
}
