import { NextResponse } from "next/server";
import { TeacherFileType } from "@prisma/client";

import { requireVerifiedCognitoAuth } from "@/lib/verifiedCognitoAuth";
import { createStableDownloadUrl } from "@/lib/s3";

import {
  getApprovedCourseById,
  getOtherApprovedCoursesByTeacher,
} from "@/features/parent/server/course.service";
import { countGroupSeats } from "@/features/parent/server/enrollment/group";
import { isGroupType } from "@/features/courses/utils/groupClass";
import {
  advanceGroupWaitlistSafely,
  getGroupWaitlistCounts,
} from "@/features/shared/server/groupWaitlist.service";
import { isGroupClosing } from "@/features/shared/server/groupContinue.service";
import { getTeacherRatingSummary } from "@/features/shared/server/review.service";

type CourseDetailRow = NonNullable<
  Awaited<ReturnType<typeof getApprovedCourseById>>
>;
type OtherCourseRow = Awaited<
  ReturnType<typeof getOtherApprovedCoursesByTeacher>
>[number];

/**
 * GET /api/parent/courses/[courseId]
 *
 * A single course's full detail, plus a short list of other
 * courses by the same teacher. See getApprovedCourseById() for
 * why this is restricted to CourseStatus.APPROVED only — a 404 is
 * returned both when the course doesn't exist and when it exists
 * but isn't approved yet, so the response never reveals which case
 * it is.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  try {
    const { courseId } = await params;

    const auth = await requireVerifiedCognitoAuth(req, "parent");

    if ("error" in auth) {
      return auth.error;
    }

    const course = await getApprovedCourseById(courseId);

    if (!course) {
      return NextResponse.json(
        { error: "Course not found." },
        { status: 404 },
      );
    }

    // Rating shown is the teacher's own overall average (see
    // getTeacherRatingSummary) — every "other course by this teacher"
    // shares the same teacherId, so one lookup covers all of them.
    const rating = await getTeacherRatingSummary(course.teacherId);

    const [courseWithMedia, otherCourses] = await Promise.all([
      attachCourseMedia(course, rating),
      getOtherApprovedCoursesByTeacher(course.teacherId, course.id).then(
        (courses) =>
          Promise.all(courses.map((c) => attachThumbnail(c, rating))),
      ),
    ]);

    const isGroup = isGroupType(course.type);

    // Waitlist: move the queue along first so a lapsed offer / freed seat is counted right.
    if (isGroup) await advanceGroupWaitlistSafely(course.id);

    const groupSeatsTaken = isGroup ? await countGroupSeats(course.id) : undefined;
    const waitlist = isGroup ? (await getGroupWaitlistCounts([course.id])).get(course.id) : undefined;

    return NextResponse.json({
      success: true,
      course: {
        ...courseWithMedia,
        groupSeatsTaken,
        groupClosed: isGroup ? await isGroupClosing(course.id) : false,
        ...(waitlist
          ? { groupWaitlistCount: waitlist.count, groupOfferedSeats: waitlist.offered }
          : {}),
      },
      otherCourses,
    });
  } catch (error) {
    console.error("Parent course detail GET error:", error);

    return NextResponse.json(
      { error: "Failed to fetch course." },
      { status: 500 },
    );
  }
}

type TeacherRating = Awaited<ReturnType<typeof getTeacherRatingSummary>>;

/**
 * Resolves the course's own thumbnail/intro-video keys, plus the
 * teacher's profile-photo/intro-video keys (pulled from
 * TeacherFile), into short-lived presigned S3 GET URLs, and attaches
 * the teacher's overall rating.
 */
async function attachCourseMedia(course: CourseDetailRow, rating: TeacherRating) {
  const teacherPhoto = course.teacher.files.find(
    (file) => file.type === TeacherFileType.PROFILE_PHOTO,
  );
  const teacherIntroVideo = course.teacher.files.find(
    (file) => file.type === TeacherFileType.INTRO_VIDEO,
  );

  const [thumbnailUrl, introVideoUrl, teacherPhotoUrl, teacherIntroVideoUrl] =
    await Promise.all([
      course.thumbnailKey
        ? createStableDownloadUrl(course.thumbnailKey)
        : null,
      course.introVideoKey
        ? createStableDownloadUrl(course.introVideoKey)
        : null,
      teacherPhoto ? createStableDownloadUrl(teacherPhoto.s3Key) : null,
      teacherIntroVideo
        ? createStableDownloadUrl(teacherIntroVideo.s3Key)
        : null,
    ]);

  return {
    ...course,
    thumbnailUrl,
    introVideoUrl,
    teacher: {
      id: course.teacher.id,
      firstName: course.teacher.firstName,
      lastName: course.teacher.lastName,
      visibleName: course.teacher.visibleName,
      aboutMe: course.teacher.aboutMe,
      city: course.teacher.city,
      country: course.teacher.country,
      photoUrl: teacherPhotoUrl,
      introVideoUrl: teacherIntroVideoUrl,
      averageRating: rating.averageRating,
      reviewCount: rating.totalReviews,
    },
  };
}

async function attachThumbnail(course: OtherCourseRow, rating: TeacherRating) {
  return {
    ...course,
    teacher: {
      ...course.teacher,
      averageRating: rating.averageRating,
      reviewCount: rating.totalReviews,
    },
    thumbnailUrl: course.thumbnailKey
      ? await createStableDownloadUrl(course.thumbnailKey)
      : null,
    introVideoUrl: course.introVideoKey
      ? await createStableDownloadUrl(course.introVideoKey)
      : null,
  };
}
