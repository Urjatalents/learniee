import { NextResponse } from "next/server";

import { requireVerifiedCognitoAuth } from "@/lib/verifiedCognitoAuth";

import { getApprovedCourses } from "@/features/parent/server/course.service";
import { SEAT_HOLDING_STATUSES } from "@/features/parent/server/enrollment/group";
import { ageFitsGroup, isGroupType, studentAgeYears } from "@/features/courses/utils/groupClass";
import { countWaitingByCourse } from "@/features/shared/server/groupWaitlist.service";
import { prisma } from "@/lib/prisma";
import { decorateCatalogueCourses } from "@/features/courses/server/catalogue.service";

/**
 * GET
 *
 * Courses visible to Parents. See getApprovedCourses() for why
 * this is restricted to CourseStatus.APPROVED only.
 */
export async function GET(req: Request) {
  try {
    const auth = await requireVerifiedCognitoAuth(req, "parent");

    if ("error" in auth) {
      return auth.error;
    }

    const approved = await getApprovedCourses();

    // Group classes: only those whose age range fits at least one of this
    // parent's children (when the children's ages are known), plus how many
    // seats are taken so the card can say "Full".
    const parent = await prisma.parentProfile.findUnique({
      where: { cognitoSub: auth.payload.sub },
      select: { students: { select: { age: true, dateOfBirth: true } } },
    });
    const childAges = (parent?.students ?? [])
      .map((s) => studentAgeYears(s))
      .filter((a): a is number => a !== null);

    const groupIds = approved.filter((c) => isGroupType(c.type)).map((c) => c.id);
    const seatRows = groupIds.length
      ? await prisma.enrollment.groupBy({
          by: ["courseId"],
          where: { courseId: { in: groupIds }, status: { in: SEAT_HOLDING_STATUSES } },
          _count: { _all: true },
        })
      : [];
    const seats = new Map(seatRows.map((r) => [r.courseId, r._count._all]));
    const waiting = await countWaitingByCourse(groupIds);

    const courses = approved
      .filter(
        (c) =>
          !isGroupType(c.type) ||
          childAges.length === 0 ||
          childAges.some((age) => ageFitsGroup(age, c.groupAgeMin, c.groupAgeMax)),
      )
      .map((c) =>
        isGroupType(c.type)
          ? { ...c, groupSeatsTaken: seats.get(c.id) ?? 0, groupWaitingCount: waiting.get(c.id) ?? 0 }
          : c,
      );

    const coursesWithThumbnails = await decorateCatalogueCourses(courses);

    return NextResponse.json({
      success: true,
      courses: coursesWithThumbnails,
    });
  } catch (error) {
    console.error("Parent courses GET error:", error);

    return NextResponse.json(
      { error: "Failed to fetch courses." },
      { status: 500 },
    );
  }
}

