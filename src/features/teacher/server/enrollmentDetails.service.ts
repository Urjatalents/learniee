import { isGroupType } from "@/features/courses/utils/groupClass";
import { getStudentPhotoUrls } from "@/features/shared/server/studentPhoto.service";
import { buildCyclePlan } from "@/features/shared/utils/cyclePlan";
import { sessionLengthForCourse } from "@/features/shared/utils/sessionLength";
import { dateToCalendarDate, toDateKey } from "@/lib/platformTime";
import { prisma } from "@/lib/prisma";

/**
 * One enrollment request in full, for the Teacher who owns it: the exact class
 * dates (same plan builder that creates the sessions) and the child's profile.
 * Returns null when it doesn't exist or belongs to another Teacher.
 */
export async function getTeacherEnrollmentDetails(enrollmentId: string, teacherId: string) {
  // teacherId scope: a Teacher can only ever read their own requests.
  return loadEnrollmentDetails({ id: enrollmentId, teacherId });
}

/** Same details for Admin (any enrollment). Call only after a verified Admin check. */
export async function getAdminEnrollmentDetails(enrollmentId: string) {
  return loadEnrollmentDetails({ id: enrollmentId });
}

async function loadEnrollmentDetails(where: { id: string; teacherId?: string }) {
  const e = await prisma.enrollment.findFirst({
    where,
    select: {
      id: true,
      isLegacy: true,
      planType: true,
      cycleStartDate: true,
      scheduleDays: true,
      scheduleTime: true,
      sessionsPerMonth: true,
      noOfMonths: true,
      sessionLengthMinutes: true,
      revisionNote: true,
      createdAt: true,
      student: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          visibleName: true,
          gender: true,
          age: true,
          standard: true,
          board: true,
          currentSchoolName: true,
          learningDifficulties: true,
        },
      },
      parent: { select: { firstName: true, lastName: true, visibleName: true } },
      course: {
        select: {
          courseTitle: true,
          subject: true,
          type: true,
          duration: true,
          price: true,
          groupMaxStudents: true,
          groupMode: true,
          groupJoinMode: true,
          groupKind: true,
          groupRecurrence: true,
          groupDays: true,
          groupTime: true,
          groupStartDate: true,
          groupEndDate: true,
          groupRegStartDate: true,
          groupRegEndDate: true,
          groupAgeMin: true,
          groupAgeMax: true,
        },
      },
      chatRoom: { select: { id: true } },
      cycles: { orderBy: { cycleNumber: "desc" }, take: 1, select: { customDates: true } },
    },
  });

  if (!e) return null;

  // Legacy enrollments have no fixed dates (sessions are generated as they go).
  const plan = e.isLegacy
    ? null
    : buildCyclePlan(
        toDateKey(dateToCalendarDate(e.cycleStartDate)),
        e.scheduleDays,
        e.planType,
        (e.cycles[0]?.customDates ?? []).map((d) => toDateKey(dateToCalendarDate(d))),
        isGroupType(e.course.type) && e.course.groupEndDate
          ? toDateKey(dateToCalendarDate(e.course.groupEndDate))
          : null,
      );

  const photos = await getStudentPhotoUrls([e.student.id]);
  const dayKey = (d: Date | null) => (d ? toDateKey(dateToCalendarDate(d)) : null);
  const isGroup = isGroupType(e.course.type);

  return {
    id: e.id,
    isLegacy: e.isLegacy,
    planType: e.planType,
    startDate: toDateKey(dateToCalendarDate(e.cycleStartDate)),
    classDates: plan ? plan.sessionDates.map(toDateKey) : [],
    scheduleDays: e.scheduleDays,
    scheduleTime: e.scheduleTime,
    sessionsPerMonth: e.sessionsPerMonth,
    noOfMonths: e.noOfMonths,
    lengthMinutes: e.sessionLengthMinutes ?? sessionLengthForCourse(e.course.duration),
    revisionNote: e.revisionNote,
    requestedAt: e.createdAt.toISOString(),
    student: { ...e.student, photoUrl: photos.get(e.student.id) ?? null },
    parent: e.parent,
    course: { title: e.course.courseTitle, subject: e.course.subject, type: e.course.type },
    // Group classes only: what the teacher fixed (shown to Admin and Teacher).
    group: isGroup
      ? {
          maxStudents: e.course.groupMaxStudents,
          mode: e.course.groupMode,
          joinMode: e.course.groupJoinMode,
          kind: e.course.groupKind,
          recurrence: e.course.groupRecurrence,
          days: e.course.groupDays,
          time: e.course.groupTime,
          startDate: dayKey(e.course.groupStartDate),
          endDate: dayKey(e.course.groupEndDate),
          regStartDate: dayKey(e.course.groupRegStartDate),
          regEndDate: dayKey(e.course.groupRegEndDate),
          ageMin: e.course.groupAgeMin,
          ageMax: e.course.groupAgeMax,
          pricePerSession: Number(e.course.price),
        }
      : null,
    chatRoomId: e.chatRoom?.id ?? null,
  };
}

export type EnrollmentDetails = NonNullable<Awaited<ReturnType<typeof loadEnrollmentDetails>>>;
