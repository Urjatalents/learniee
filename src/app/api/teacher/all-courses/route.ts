import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { requireTeacherId } from "@/features/teacher/server/auth";
import { getApprovedCourses } from "@/features/parent/server/course.service";
import { SEAT_HOLDING_STATUSES } from "@/features/parent/server/enrollment/group";
import { decorateCatalogueCourses } from "@/features/courses/server/catalogue.service";
import { isGroupType } from "@/features/courses/utils/groupClass";

/**
 * GET
 *
 * Every APPROVED course on the platform (the Parent catalogue), read-only,
 * for approved Teachers.
 */
export async function GET(req: Request) {
  try {
    const teacher = await requireTeacherId(req);

    if ("error" in teacher) {
      return teacher.error;
    }

    const approved = await getApprovedCourses();

    const groupIds = approved.filter((c) => isGroupType(c.type)).map((c) => c.id);
    const seatRows = groupIds.length
      ? await prisma.enrollment.groupBy({
          by: ["courseId"],
          where: { courseId: { in: groupIds }, status: { in: SEAT_HOLDING_STATUSES } },
          _count: { _all: true },
        })
      : [];
    const seats = new Map(seatRows.map((r) => [r.courseId, r._count._all]));

    const courses = await decorateCatalogueCourses(approved);

    return NextResponse.json({
      success: true,
      courses: courses.map((c) => ({
        ...c,
        isOwn: c.teacherId === teacher.teacherId,
        ...(isGroupType(c.type) && { groupSeatsTaken: seats.get(c.id) ?? 0 }),
      })),
    });
  } catch (error) {
    console.error("Teacher all-courses GET error:", error);

    return NextResponse.json({ error: "Failed to fetch courses." }, { status: 500 });
  }
}
