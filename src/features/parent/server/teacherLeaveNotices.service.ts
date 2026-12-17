import "server-only";

import type { DashboardTeacherLeave } from "@/features/parent/types/dashboard";
import { isGroupType } from "@/features/courses/utils/groupClass";
import {
  calendarDateToDate,
  dateToCalendarDate,
  toDateKey,
  todayInPlatformTz,
} from "@/lib/platformTime";
import { prisma } from "@/lib/prisma";
import { ClassSessionStatus, EnrollmentStatus, LeaveRequestStatus } from "@prisma/client";

/**
 * Teacher leaves a parent should know about: approved leaves of the teachers
 * of their running classes that haven't ended, or still have a class waiting
 * for a new date. One entry per leave and class. Scoped by `parentId`.
 */
export async function listTeacherLeaveNotices(
  parentId: string,
  now: Date = new Date(),
): Promise<DashboardTeacherLeave[]> {
  const enrollments = await prisma.enrollment.findMany({
    where: { parentId, status: { in: [EnrollmentStatus.ACTIVE, EnrollmentStatus.APPROVED] } },
    select: {
      id: true,
      teacherId: true,
      studentId: true,
      course: { select: { courseTitle: true, type: true } },
      teacher: { select: { firstName: true, lastName: true, visibleName: true } },
    },
  });

  if (enrollments.length === 0) return [];

  const held = await prisma.classSession.findMany({
    where: {
      parentId,
      status: ClassSessionStatus.PENDING_RESCHEDULE,
      heldForLeaveId: { not: null },
    },
    select: { enrollmentId: true, heldForLeaveId: true, startsAt: true },
    orderBy: { startsAt: "asc" },
  });

  const leaves = await prisma.leaveRequest.findMany({
    where: {
      teacherId: { in: enrollments.map((e) => e.teacherId) },
      status: LeaveRequestStatus.APPROVED,
      OR: [
        { endDate: { gte: calendarDateToDate(todayInPlatformTz(now)) } },
        { id: { in: held.flatMap((h) => (h.heldForLeaveId ? [h.heldForLeaveId] : [])) } },
      ],
    },
    orderBy: { startDate: "asc" },
  });

  if (leaves.length === 0) return [];

  const changed = await prisma.classSession.findMany({
    where: {
      parentId,
      OR: [
        { movedForLeaveId: { in: leaves.map((l) => l.id) } },
        { status: ClassSessionStatus.EXCUSED, heldForParentLeaveId: null },
      ],
    },
    select: {
      enrollmentId: true,
      movedForLeaveId: true,
      movedFromStartsAt: true,
      startsAt: true,
      scheduledDate: true,
      status: true,
    },
    orderBy: { startsAt: "asc" },
  });

  return leaves.flatMap((leave) =>
    enrollments
      .filter((e) => e.teacherId === leave.teacherId)
      .map((e) => ({
        key: `${leave.id}:${e.id}`,
        enrollmentId: e.id,
        studentId: e.studentId,
        teacherName: e.teacher.visibleName || `${e.teacher.firstName} ${e.teacher.lastName}`.trim(),
        courseTitle: e.course.courseTitle || "Class",
        isGroup: isGroupType(e.course.type),
        startDate: toDateKey(dateToCalendarDate(leave.startDate)),
        endDate: toDateKey(dateToCalendarDate(leave.endDate)),
        moved: changed.flatMap((s) =>
          s.enrollmentId === e.id &&
          s.movedForLeaveId === leave.id &&
          s.movedFromStartsAt &&
          s.startsAt
            ? [{ from: s.movedFromStartsAt.toISOString(), to: s.startsAt.toISOString() }]
            : [],
        ),
        awaiting: held.flatMap((h) =>
          h.enrollmentId === e.id && h.heldForLeaveId === leave.id && h.startsAt
            ? [h.startsAt.toISOString()]
            : [],
        ),
        excused: changed.flatMap((s) =>
          s.enrollmentId === e.id &&
          s.status === ClassSessionStatus.EXCUSED &&
          s.startsAt &&
          s.scheduledDate >= leave.startDate &&
          s.scheduledDate <= leave.endDate
            ? [s.startsAt.toISOString()]
            : [],
        ),
      })),
  );
}
