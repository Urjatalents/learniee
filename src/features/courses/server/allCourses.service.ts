import "server-only";

import { CourseStatus } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { createPresignedDownloadUrl } from "@/lib/s3";

import {
  getCardTeacherInfo,
  getGroupSeatsTaken,
} from "@/features/courses/server/courseCardData.service";
import { isGroupType } from "@/features/courses/utils/groupClass";

/**
 * Every APPROVED course on the platform, for the Teacher "All courses" tab.
 * Same rule as the Parent list (approved only), with the same card data:
 * teacher name / photo / rating, image + hover video, seats taken.
 */
export async function getAllApprovedCourses(viewerTeacherId: string) {
  const courses = await prisma.course.findMany({
    where: { status: CourseStatus.APPROVED },
    orderBy: { createdAt: "desc" },
  });

  if (courses.length === 0) return [];

  const [teachers, seats] = await Promise.all([
    getCardTeacherInfo(courses.map((c) => c.teacherId)),
    getGroupSeatsTaken(courses),
  ]);

  // A failed signature only drops that one media item, never the whole list.
  return Promise.all(
    courses.map(async (course) => ({
      ...course,
      isOwn: course.teacherId === viewerTeacherId,
      teacher: teachers.get(course.teacherId) ?? null,
      ...(isGroupType(course.type) && { groupSeatsTaken: seats.get(course.id) ?? 0 }),
      thumbnailUrl: course.thumbnailKey
        ? await createPresignedDownloadUrl(course.thumbnailKey).catch(() => null)
        : null,
      introVideoUrl: course.introVideoKey
        ? await createPresignedDownloadUrl(course.introVideoKey, 3600).catch(() => null)
        : null,
    })),
  );
}
