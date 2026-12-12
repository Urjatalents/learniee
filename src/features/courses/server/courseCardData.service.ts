import "server-only";

import { prisma } from "@/lib/prisma";

import { isGroupType } from "@/features/courses/utils/groupClass";
import { SEAT_HOLDING_STATUSES } from "@/features/parent/server/enrollment/group";
import { getTeacherRatingsByIds } from "@/features/shared/server/review.service";
import { getTeacherPhotoUrls } from "@/features/shared/server/teacherPhoto.service";

/** The teacher bits the course card shows (name, photo, rating). */
export interface CardTeacherInfo {
  firstName: string;
  lastName: string;
  visibleName: string | null;
  photoUrl: string | null;
  averageRating: number | null;
}

/** Name, photo and overall rating for each teacher id: three batched queries. */
export async function getCardTeacherInfo(
  teacherIds: string[],
): Promise<Map<string, CardTeacherInfo>> {
  const ids = Array.from(new Set(teacherIds));
  const result = new Map<string, CardTeacherInfo>();

  if (ids.length === 0) return result;

  const [teachers, ratings, photos] = await Promise.all([
    prisma.teacher.findMany({
      where: { id: { in: ids } },
      select: { id: true, firstName: true, lastName: true, visibleName: true },
    }),
    getTeacherRatingsByIds(ids),
    getTeacherPhotoUrls(ids),
  ]);

  for (const t of teachers) {
    result.set(t.id, {
      firstName: t.firstName,
      lastName: t.lastName,
      visibleName: t.visibleName,
      photoUrl: photos.get(t.id) ?? null,
      averageRating: ratings.get(t.id)?.averageRating ?? null,
    });
  }

  return result;
}

/** Seats already taken per group course (so the card can say "Full"). */
export async function getGroupSeatsTaken(
  courses: Array<{ id: string; type: string | null }>,
): Promise<Map<string, number>> {
  const groupIds = courses.filter((c) => isGroupType(c.type)).map((c) => c.id);

  if (groupIds.length === 0) return new Map();

  const rows = await prisma.enrollment.groupBy({
    by: ["courseId"],
    where: { courseId: { in: groupIds }, status: { in: SEAT_HOLDING_STATUSES } },
    _count: { _all: true },
  });

  return new Map(rows.map((r) => [r.courseId, r._count._all]));
}
