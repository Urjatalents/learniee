import { isGroupType } from "@/features/courses/utils/groupClass";
import { logActivity } from "@/features/shared/server/activityLog.service";
import { notifyAllAdmins } from "@/features/shared/server/notification.service";
import { T, displayName, safe } from "@/features/shared/server/notificationTriggers/shared";
import { formatPlatformTime } from "@/lib/platformTime";
import { prisma } from "@/lib/prisma";
import "server-only";

/**
 * Patch 13 — Admin alert on a single teacher no-show.
 *
 * Sent right after the follow-up that recorded the strike. Names the teacher,
 * the class and its date, and links to the strikes screen. Written to the
 * Activity Log too. The repeat-strike alert (Patch 12) is separate.
 *
 * Once per class: the follow-up claim already lets only one request get here
 * (and a group class records one strike, so one alert). The Activity Log row
 * is written first and checked first, so a retry can never alert twice.
 */
export function alertAdminTeacherNoShow(sessionId: string) {
  return safe("teacher no-show admin alert", async () => {
    const already = await prisma.activityLog.findFirst({
      where: {
        action: "TEACHER_STRIKE_RECORDED",
        AND: [
          { metadata: { path: ["adminAlert"], equals: "TEACHER_NO_SHOW" } },
          { metadata: { path: ["sessionId"], equals: sessionId } },
        ],
      },
      select: { id: true },
    });

    if (already) return;

    const session = await prisma.classSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        enrollmentId: true,
        teacherId: true,
        startsAt: true,
        scheduledDate: true,
        enrollment: { select: { course: { select: { courseTitle: true, type: true } } } },
        student: { select: { firstName: true, visibleName: true } },
        teacher: { select: { firstName: true, lastName: true, visibleName: true } },
      },
    });

    if (!session) return;

    const teacherName = displayName(session.teacher);
    const studentName = displayName(session.student);
    const courseTitle = session.enrollment.course.courseTitle || "the course";
    const classNoun = isGroupType(session.enrollment.course.type) ? "group class" : "class";
    const classWhen = session.startsAt
      ? formatPlatformTime(session.startsAt, true)
      : session.scheduledDate.toISOString().slice(0, 10);
    const message = `${teacherName} did not join the ${classWhen} ${classNoun} for "${courseTitle}" (${studentName}). A strike was recorded.`;

    await logActivity({
      action: "TEACHER_STRIKE_RECORDED",
      actorRole: "SYSTEM",
      description: `Admin alerted: ${message}`,
      metadata: {
        adminAlert: "TEACHER_NO_SHOW",
        sessionId: session.id,
        enrollmentId: session.enrollmentId,
        teacherId: session.teacherId,
      },
    });

    await notifyAllAdmins({
      type: T.SESSION_TEACHER_NO_SHOW,
      title: "Teacher no-show",
      message,
      link: "/admin/teacher-strikes",
    });
  });
}
