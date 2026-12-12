import "server-only";

import { createPresignedDownloadUrl } from "@/lib/s3";
import { getTeacherRatingsByIds } from "@/features/shared/server/review.service";
import type { getApprovedCourses } from "@/features/parent/server/course.service";

type ApprovedCourse = Awaited<ReturnType<typeof getApprovedCourses>>[number];

/**
 * Turns approved course rows into what a course card needs: teacher rating,
 * photo and short summary, plus presigned image / intro-video URLs.
 * Used by the Parent course list and the Teacher "All courses" list.
 */
export async function decorateCatalogueCourses<T extends ApprovedCourse>(courses: T[]) {
  // Rating shown per course is the teacher's own overall average
  // (across every review they've received, any course) — never the
  // deprecated Course.rating column. One batched query for every
  // teacher on the page instead of one per course.
  const ratings = await getTeacherRatingsByIds(
    Array.from(new Set(courses.map((course) => course.teacherId))),
  );

  // One presigned photo URL per teacher (not per course). The raw S3
  // key and the professional-info row never go to the browser — only
  // the short summary fields the Teachers tab shows.
  const photoUrls = new Map<string, string | null>();
  for (const course of courses) {
    if (photoUrls.has(course.teacherId)) continue;
    const key = course.teacher.files[0]?.s3Key;
    photoUrls.set(
      course.teacherId,
      key ? await createPresignedDownloadUrl(key).catch(() => null) : null,
    );
  }

  return Promise.all(
    courses.map(async (course) => {
      const rating = ratings.get(course.teacherId);
      const { files: _files, professionalInfo, ...teacherFields } = course.teacher;
      void _files;

      return {
        ...course,
        teacher: {
          ...teacherFields,
          photoUrl: photoUrls.get(course.teacherId) ?? null,
          qualifications: professionalInfo?.qualifications ?? null,
          experience: professionalInfo?.overallExperience ?? null,
          averageRating: rating?.averageRating ?? null,
          reviewCount: rating?.totalReviews ?? 0,
        },
        thumbnailUrl: course.thumbnailKey
          ? await createPresignedDownloadUrl(course.thumbnailKey)
          : null,
        // Hover preview. Longer expiry so a list left open still plays.
        introVideoUrl: course.introVideoKey
          ? await createPresignedDownloadUrl(course.introVideoKey, 3600)
          : null,
      };
    }),
  );
}
