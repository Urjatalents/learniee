import { NextResponse } from "next/server";

import { requireVerifiedCognitoAuth } from "@/lib/verifiedCognitoAuth";

import {
  createCourse,
  getTeacherCoursesWithActiveCounts,
  type CourseFormInput,
} from "@/features/courses/server/course.service";
import { getStandardSessionPrice } from "@/features/courses/utils/coursePricing";
import { normalizeCourseChoices } from "@/features/courses/utils/courseInput";
import { isGroupType, parseGroupMaxStudents,
  parseGroupWaitlistMax, parseGroupSchedule } from "@/features/courses/utils/groupClass";
import { sessionLengthForCourse } from "@/features/shared/utils/sessionLength";

import { prisma } from "@/lib/prisma";
import { createPresignedDownloadUrl } from "@/lib/s3";
import { getTeacherRatingSummary } from "@/features/shared/server/review.service";
import {
  AVAILABILITY_MISMATCH_CODE,
  checkCourseAgainstAvailability,
} from "@/features/courses/utils/courseAvailability";
import {
  AvailabilityError,
  assertTeacherHasAvailability,
  getTeacherAvailability,
} from "@/features/shared/server/teacherAvailability.service";
import { SlotConflictError } from "@/features/shared/server/bookingHold.service";
import {
  ClassRequestError,
  assertCanListCourseForVacancy,
  attachCourseToVacancy,
} from "@/features/shared/server/classRequest.service";

/**
 * GET
 *
 * Fetch all courses belonging to the logged-in teacher.
 */
export async function GET(req: Request) {
  try {
    const auth = await requireVerifiedCognitoAuth(req, "teacher");

    if ("error" in auth) {
      return auth.error;
    }

    const teacher = await prisma.teacher.findUnique({
      where: {
        cognitoId: auth.payload.sub,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        visibleName: true,
        files: {
          where: { type: "PROFILE_PHOTO" },
          select: { s3Key: true },
          take: 1,
        },
      },
    });

    if (!teacher) {
      return NextResponse.json(
        { error: "Teacher not found." },
        { status: 404 },
      );
    }

    const courses = await getTeacherCoursesWithActiveCounts(teacher.id);

    // Shown on the shared course card, same as Parents see it.
    const photoKey = teacher.files[0]?.s3Key;
    const rating = await getTeacherRatingSummary(teacher.id);
    const cardTeacher = {
      firstName: teacher.firstName,
      lastName: teacher.lastName,
      visibleName: teacher.visibleName,
      photoUrl: photoKey ? await createPresignedDownloadUrl(photoKey).catch(() => null) : null,
      averageRating: rating.averageRating,
    };

    // Same as the Parent course list: presigned image URL, plus a longer-lived
    // intro-video URL for the hover preview. A failed signature only drops
    // that one media item, never the whole list.
    const coursesWithMedia = await Promise.all(
      courses.map(async (course) => ({
        ...course,
        teacher: cardTeacher,
        thumbnailUrl: course.thumbnailKey
          ? await createPresignedDownloadUrl(course.thumbnailKey).catch(() => null)
          : null,
        introVideoUrl: course.introVideoKey
          ? await createPresignedDownloadUrl(course.introVideoKey, 3600).catch(() => null)
          : null,
      })),
    );

    return NextResponse.json({
      success: true,
      courses: coursesWithMedia,
    });
  } catch (error) {
    console.error("Teacher courses GET error:", error);

    return NextResponse.json(
      { error: "Failed to fetch courses." },
      { status: 500 },
    );
  }
}

/**
 * POST
 *
 * Create a new course for the logged-in teacher.
 */
export async function POST(req: Request) {
  try {
    const auth = await requireVerifiedCognitoAuth(req, "teacher");

    if ("error" in auth) {
      return auth.error;
    }

    const teacher = await prisma.teacher.findUnique({
      where: {
        cognitoId: auth.payload.sub,
      },
      select: {
        id: true,
        isIITian: true,
        approvalStatus: true,
      },
    });

    if (!teacher) {
      return NextResponse.json(
        { error: "Teacher not found." },
        { status: 404 },
      );
    }

    if (teacher.approvalStatus !== "APPROVED") {
      return NextResponse.json(
        { error: "Your teacher account is not approved.", code: "TEACHER_NOT_APPROVED" },
        { status: 403 },
      );
    }

    // A Teacher must have set their weekly availability (Calendar) before
    // listing a course, so Parents can only book timings that exist.
    try {
      await assertTeacherHasAvailability(teacher.id);
    } catch (err) {
      if (err instanceof AvailabilityError) {
        return NextResponse.json(
          { error: err.message, code: err.code },
          { status: err.status },
        );
      }
      throw err;
    }

    const input: CourseFormInput = await req.json();

    // IITian listing requires both: self-declared at onboarding Step 1
    // (`teacher.isIITian`) AND the teacher being Admin-approved
    // ("verified", `approvalStatus === APPROVED`). This is always
    // re-derived from the DB and overrides whatever the client sent —
    // never trust a client-computed price/flag, same principle as
    // priceCourse() in course.service.ts. An unapproved or
    // non-self-declared teacher can never get isIITian:true through,
    // no matter what the request body contains.
    input.isIITian = Boolean(teacher.isIITian) && teacher.approvalStatus === "APPROVED";

    if (!input.courseTitle?.trim()) {
      return NextResponse.json(
        { error: "Course title is required." },
        { status: 400 },
      );
    }

    // Resolve "Other" subject / "Custom" frequency & modules / grade range
    // into the plain stored strings (and reject anything malformed).
    const choices = normalizeCourseChoices(input);

    if (!choices.ok) {
      return NextResponse.json({ error: choices.error }, { status: 400 });
    }

    input.subject = choices.subject;
    input.grade = choices.grade;
    input.frequency = choices.frequency;
    input.modules = choices.modules;
    input.language = choices.language;

    // Group classes: the temporary group-size option is required and bounded.
    if (isGroupType(input.type)) {
      const group = parseGroupMaxStudents(input.groupMaxStudents);

      if (!group.ok) {
        return NextResponse.json({ error: group.error }, { status: 400 });
      }

      const waitlist = parseGroupWaitlistMax(input.groupWaitlistMax);

      if (!waitlist.ok) {
        return NextResponse.json({ error: waitlist.error }, { status: 400 });
      }

      // Weekly days + time, time-bound / open mode and the price per cycle.
      const schedule = parseGroupSchedule(input);

      if (!schedule.ok) {
        return NextResponse.json({ error: schedule.error }, { status: 400 });
      }

      // Per-session price, validated by parseGroupSchedule.
      input.price = String(schedule.value.pricePerSession);
    }

    // Days / time must sit inside the Teacher's weekly availability. To
    // offer other times they update Calendar and create the course again.
    const fit = checkCourseAgainstAvailability(
      await getTeacherAvailability(teacher.id),
      {
        type: input.type,
        duration: input.duration,
        frequency: input.frequency,
        timeSlot: input.timeSlot,
        groupDays: input.groupDays,
        groupTime: input.groupTime,
      },
    );

    if (!fit.ok) {
      return NextResponse.json(
        { error: fit.error, code: AVAILABILITY_MISMATCH_CODE },
        { status: 422 },
      );
    }

    if (input.certificateEnabled) {
      const threshold = Number(input.certificateSessionThreshold);

      if (!Number.isFinite(threshold) || threshold < 1) {
        return NextResponse.json(
          { error: "Certificate session threshold must be a positive number." },
          { status: 400 },
        );
      }
    }

    // Listing for an accepted class-request vacancy: check the Teacher
    // really accepted it (and hasn't listed one yet) before creating.
    const classRequestId =
      typeof input.classRequestId === "string" && input.classRequestId
        ? input.classRequestId
        : null;

    if (classRequestId) {
      const vacancy = await assertCanListCourseForVacancy(teacher.id, classRequestId);

      // The parent was quoted the grade's fixed hourly rate, so the listing
      // uses exactly that, scaled by the lecture duration — never what the
      // client sent, and never the IITian rate.
      if (vacancy.pricePerSession != null) {
        input.grade = vacancy.grade ?? input.grade;
        input.isIITian = false;
        input.price = String(
          getStandardSessionPrice(input.grade, false, sessionLengthForCourse(input.duration)),
        );
      }
    }

    // Teachers set their own price (no fixed grade/IITian rates). A vacancy
    // listing has already been given the request's fixed price above.
    const price = Number(input.price);

    if (!Number.isFinite(price) || price <= 0) {
      return NextResponse.json(
        { error: "Enter a parent fee per session greater than 0." },
        { status: 400 },
      );
    }

    const course = await createCourse(
      teacher.id,
      input,
    );

    if (classRequestId) {
      await attachCourseToVacancy(teacher.id, classRequestId, course.id);
    }

    return NextResponse.json(
      {
        success: true,
        course,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof ClassRequestError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    if (error instanceof SlotConflictError) {
      return NextResponse.json(
        {
          error: `${error.message} A group holds its time from the moment it is listed, so pick a time that is still free.`,
          code: "SLOT_CONFLICT",
        },
        { status: 409 },
      );
    }

    console.error("Teacher course POST error:", error);

    return NextResponse.json(
      { error: "Failed to create course." },
      { status: 500 },
    );
  }
}