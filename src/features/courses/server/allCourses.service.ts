import "server-only";

import { CourseStatus, EnrollmentStatus } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { createPresignedDownloadUrl } from "@/lib/s3";

/**
 * Every APPROVED course on the platform, for the Teacher "All courses" tab.
 * Same rule as the Parent list (approved only). Shaped like the Teacher's own
 * course rows so the existing Teacher course card renders them unchanged.
 */
export async function getAllApprovedCourses() {
  const courses = await prisma.course.findMany({
    where: { status: CourseStatus.APPROVED },
    orderBy: { createdAt: "desc" },
  });

  if (courses.length === 0) return [];

  const grouped = await prisma.enrollment.groupBy({
    by: ["courseId"],
    where: {
      status: EnrollmentStatus.ACTIVE,
      courseId: { in: courses.map((c) => c.id) },
    },
    _count: { _all: true },
  });
  const counts = new Map(grouped.map((g) => [g.courseId, g._count._all]));

  // A failed signature only drops that one media item, never the whole list.
  return Promise.all(
    courses.map(async (course) => ({
      ...course,
      activeStudents: counts.get(course.id) ?? 0,
      thumbnailUrl: course.thumbnailKey
        ? await createPresignedDownloadUrl(course.thumbnailKey).catch(() => null)
        : null,
      introVideoUrl: course.introVideoKey
        ? await createPresignedDownloadUrl(course.introVideoKey, 3600).catch(() => null)
        : null,
    })),
  );
}
