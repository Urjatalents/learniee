import {
    createNotification,
    notifyAllAdmins
} from "@/features/shared/server/notification.service";
import { isGroupType } from "@/features/courses/utils/groupClass";
import type { ParentNoShowResult } from "@/features/shared/server/parentNoShow/hold";
import type { NobodyShowsResult } from "@/features/shared/server/parentNoShow/nobodyShows";
import { formatDayMonth } from "@/features/shared/utils/cyclePlan";
import { formatPlatformTime, type CalendarDate } from "@/lib/platformTime";
import { prisma } from "@/lib/prisma";
import "server-only";
import { R, T, displayName, loadEnrollmentContext, safe } from './shared';

// ---------------------------------------------------------------------------
// Session follow-ups and leave shifts (Part 1C)
// ---------------------------------------------------------------------------

export interface SessionFollowUpNotice {
  sessionId: string;
  /** The outcome that caused the follow-up. */
  outcome:
    | "TEACHER_NO_SHOW"
    | "STUDENT_NO_SHOW"
    | "NOBODY_JOINED"
    | "TEACHER_CANCELLED"
    | "EXCUSED";
  /** When the make-up starts, or null if none was created. */
  makeupStartsAt: Date | null;
  /** True when a make-up was wanted but no slot fits inside the 45-day window. */
  makeupWanted: boolean;
  strikeRecorded: boolean;
  /** Patch 12: strikes in this cycle reached the repeat-strike threshold. */
  repeatStrike?: { kind: "TEACHER" | "PARENT"; count: number } | null;
  /** Patch 6B: student no-show only. */
  parentNoShow?: ParentNoShowResult | null;
  /** Patch 6C: "nobody joined" on an Individual class. */
  nobodyShows?: NobodyShowsResult | null;
  /** Patch 6C (HELD): when the next class starts — the pick-a-date limit. */
  pickByAt?: Date | null;
  /** Patch 6C (HELD): the cycle's last allowed day (YYYY-MM-DD). */
  pickByDay?: string | null;
}
/**
 * One call per applied follow-up (the caller only invokes it for the
 * request that actually applied it, so nothing here can double-send):
 * the parent hears what happened and what replaces the class, the
 * teacher hears about a make-up or strike, and Admin is alerted to a
 * teacher no-show. Uses the existing in-app notification feed.
 */
export function notifySessionFollowUp(notice: SessionFollowUpNotice) {
  return safe("session follow-up", async () => {
    const session = await prisma.classSession.findUnique({
      where: { id: notice.sessionId },
      select: {
        id: true,
        parentId: true,
        teacherId: true,
        startsAt: true,
        scheduledDate: true,
        heldForParentLeaveId: true,
        enrollment: { select: { courseId: true, course: { select: { courseTitle: true, type: true } } } },
        student: { select: { firstName: true, visibleName: true } },
        teacher: { select: { firstName: true, lastName: true, visibleName: true } },
      },
    });
    if (!session) return;

    const courseTitle = session.enrollment.course.courseTitle || "the course";
    const isGroup = isGroupType(session.enrollment.course.type) && session.startsAt !== null;
    const classNoun = isGroup ? "group class" : "class";

    // Group class: the teacher holds ONE class for the whole group, so they
    // are told about its make-up once, not once per student. The follow-ups
    // run one after another; every one but the first stays quiet. (A student
    // whose follow-up isn't applied yet never silences the others, so the
    // worst case is a repeat, never a missing notice.)
    const teacherAlreadyTold =
      isGroup && session.startsAt
        ? (await prisma.classSession.count({
            where: {
              id: { lt: session.id },
              startsAt: session.startsAt,
              enrollment: { courseId: session.enrollment.courseId },
              followUpAppliedAt: { not: null },
            },
          })) > 0
        : false;
    const classWhen = session.startsAt
      ? formatPlatformTime(session.startsAt, true)
      : session.scheduledDate.toISOString().slice(0, 10);
    const makeupWhen = notice.makeupStartsAt ? formatPlatformTime(notice.makeupStartsAt, true) : null;
    const teacherName = displayName(session.teacher);
    const studentName = displayName(session.student);

    const makeupLine = makeupWhen
      ? ` A make-up class is scheduled for ${makeupWhen}.`
      : notice.makeupWanted
        ? notice.outcome === "EXCUSED"
          ? " No make-up slot fits after the leave either, so this class is excused: it is not counted and not held against you."
          : " No make-up slot fits inside this cycle's 45-day window, so this class will not be counted."
        : "";

    if (notice.outcome === "STUDENT_NO_SHOW") {
      if (notice.repeatStrike?.kind === "PARENT") {
        await notifyRepeatStrike(notice.repeatStrike, {
          teacherId: session.teacherId,
          parentId: session.parentId,
          teacherName,
          studentName,
          courseTitle,
        });
      }

      if (notice.parentNoShow === "HELD") {
        await createNotification({
          recipientId: session.parentId,
          recipientRole: R.PARENT,
          type: T.PARENT_STRIKE_RECORDED,
          title: "Class missed: pick a new date",
          message: `Warning: ${studentName} did not join the ${classWhen} class for "${courseTitle}", so a strike was recorded. Pick a new date for it before this cycle's 45 days end, or it counts as done. Another missed class in this cycle will count as done.`,
          link: `/parent/classes/${session.id}/join`,
        });
        await createNotification({
          recipientId: session.teacherId,
          recipientRole: R.TEACHER,
          type: T.SESSION_STUDENT_NO_SHOW,
          title: "Student absent",
          message: `${studentName} did not join the ${classWhen} class for "${courseTitle}". The parent will pick a new date. You are paid once it is held, or when the cycle ends if no date is picked.`,
          link: "/teacher/calendar",
        });
        return;
      }

      if (notice.parentNoShow === "STRIKE_COUNTED") {
        await createNotification({
          recipientId: session.parentId,
          recipientRole: R.PARENT,
          type: T.PARENT_STRIKE_RECORDED,
          title: "Class missed",
          message: `Warning: ${studentName} did not join the ${classWhen} class for "${courseTitle}", so a strike was recorded. There is no time left in this cycle to move it, so it counts.`,
          link: "/parent/calendar",
        });
        return;
      }

      await createNotification({
        recipientId: session.parentId,
        recipientRole: R.PARENT,
        type: T.SESSION_STUDENT_NO_SHOW,
        title: "Class missed",
        message: `${studentName} did not join the ${classWhen} class for "${courseTitle}". The class still counts toward this cycle.`,
        link: "/parent/calendar",
      });
      return;
    }

    if (notice.outcome === "EXCUSED") {
      await createNotification({
        recipientId: session.parentId,
        recipientRole: R.PARENT,
        type: makeupWhen ? T.SESSION_MAKEUP_SCHEDULED : T.SESSION_MOVED_FOR_LEAVE,
        title: makeupWhen ? "Make-up class scheduled" : "Class excused",
        message: `The ${classWhen} class for "${courseTitle}" is excused because ${session.heldForParentLeaveId ? `${studentName} is` : `${teacherName} is`} on ${session.heldForParentLeaveId ? "leave" : "approved leave"}.${makeupLine}`,
        link: "/parent/calendar",
      });

      if (makeupWhen && !teacherAlreadyTold) {
        await createNotification({
          recipientId: session.teacherId,
          recipientRole: R.TEACHER,
          type: T.SESSION_MAKEUP_SCHEDULED,
          title: "Make-up class scheduled",
          message: isGroup
            ? `A make-up class for your "${courseTitle}" group is scheduled for ${makeupWhen}.`
            : `A make-up class for "${courseTitle}" (${studentName}) is scheduled for ${makeupWhen}.`,
          link: "/teacher/calendar",
        });
      }

      return;
    }

    if (notice.outcome === "NOBODY_JOINED" && notice.nobodyShows === "HELD") {
      const limit = notice.pickByAt
        ? `before your next class starts (${formatPlatformTime(notice.pickByAt, true)})`
        : `by ${notice.pickByDay ?? "the end of this cycle's 45 days"}`;

      await createNotification({
        recipientId: session.parentId,
        recipientRole: R.PARENT,
        type: T.SESSION_TEACHER_NO_SHOW,
        title: "Nobody joined: pick a new date",
        message: `Nobody joined the ${classWhen} class for "${courseTitle}". Pick a new date for it ${limit}. If you don't, or no free time fits, it is cancelled: you are still charged for it and the teacher is not paid.`,
        link: `/parent/classes/${session.id}/join`,
      });
      await createNotification({
        recipientId: session.teacherId,
        recipientRole: R.TEACHER,
        type: T.SESSION_STUDENT_NO_SHOW,
        title: "Nobody joined",
        message: `Nobody joined the ${classWhen} class for "${courseTitle}" (${studentName}). The parent will pick a new date. If they don't, the class is cancelled and you are not paid for it.`,
        link: "/teacher/calendar",
      });
      return;
    }

    if (notice.outcome === "NOBODY_JOINED" && notice.nobodyShows === "CANCELLED") {
      await createNotification({
        recipientId: session.parentId,
        recipientRole: R.PARENT,
        type: T.SESSION_TEACHER_NO_SHOW,
        title: "Class cancelled",
        message: `Nobody joined the ${classWhen} class for "${courseTitle}", and it can't be moved (no free time left in this cycle's 45 days, or it was already moved once), so it is cancelled. You are still charged for it and the teacher is not paid.`,
        link: "/parent/calendar",
      });
      return;
    }

    const parentMessage =
      notice.outcome === "TEACHER_NO_SHOW"
        ? `${teacherName} did not join the ${classWhen} ${classNoun} for "${courseTitle}".${makeupLine}`
        : notice.outcome === "NOBODY_JOINED"
          ? `Nobody joined the ${classWhen} ${classNoun} for "${courseTitle}", so it was cancelled.${makeupLine}`
          : `${teacherName} cancelled the ${classWhen} ${classNoun} for "${courseTitle}".${makeupLine}`;

    await createNotification({
      recipientId: session.parentId,
      recipientRole: R.PARENT,
      type: makeupWhen ? T.SESSION_MAKEUP_SCHEDULED : T.SESSION_TEACHER_NO_SHOW,
      title: makeupWhen ? "Make-up class scheduled" : "Class not held",
      message: parentMessage,
      link: "/parent/calendar",
    });

    if (makeupWhen && !teacherAlreadyTold) {
      await createNotification({
        recipientId: session.teacherId,
        recipientRole: R.TEACHER,
        type: T.SESSION_MAKEUP_SCHEDULED,
        title: "Make-up class scheduled",
        message: isGroup
          ? `A make-up class for your "${courseTitle}" group is scheduled for ${makeupWhen}.`
          : `A make-up class for "${courseTitle}" (${studentName}) is scheduled for ${makeupWhen}.`,
        link: "/teacher/calendar",
      });
    }

    if (notice.strikeRecorded) {
      await createNotification({
        recipientId: session.teacherId,
        recipientRole: R.TEACHER,
        type: T.TEACHER_STRIKE_RECORDED,
        title: "Strike recorded",
        message:
          notice.outcome === "TEACHER_NO_SHOW"
            ? `A strike was recorded because you did not join the ${classWhen} class for "${courseTitle}".`
            : `A strike was recorded because you cancelled the ${classWhen} class for "${courseTitle}".`,
        link: "/teacher/classes",
      });
    }

    // Patch 12: one Admin alert per recorded strike (a group class has one
    // strike, so one alert, not one per student).
    if (notice.outcome === "TEACHER_NO_SHOW" && notice.strikeRecorded) {
      await notifyAllAdmins({
        type: T.SESSION_TEACHER_NO_SHOW,
        title: "Teacher no-show",
        message: `${teacherName} did not join the ${classWhen} class for "${courseTitle}" (${studentName}). A strike was recorded.`,
        link: "/admin/teacher-strikes",
      });
    }

    if (notice.repeatStrike?.kind === "TEACHER") {
      await notifyRepeatStrike(notice.repeatStrike, {
        teacherId: session.teacherId,
        parentId: session.parentId,
        teacherName,
        studentName,
        courseTitle,
      });
    }
  });
}
/**
 * Patch 12: repeat-strike rule. Admin gets an alert; the teacher / parent
 * gets a warning. Nothing is suspended automatically — Admin decides.
 */
async function notifyRepeatStrike(
  hit: { kind: "TEACHER" | "PARENT"; count: number },
  who: {
    teacherId: string;
    parentId: string;
    teacherName: string;
    studentName: string;
    courseTitle: string;
  },
) {
  const isTeacher = hit.kind === "TEACHER";

  await notifyAllAdmins({
    type: isTeacher ? T.TEACHER_STRIKE_RECORDED : T.PARENT_STRIKE_RECORDED,
    title: isTeacher ? "Repeat teacher strikes" : "Repeat parent strikes",
    message: isTeacher
      ? `${who.teacherName} now has ${hit.count} strikes in one cycle of "${who.courseTitle}" (${who.studentName}). Please review.`
      : `${who.studentName}'s parent has missed ${hit.count} classes in one cycle of "${who.courseTitle}" (teacher ${who.teacherName}). Please review.`,
    link: isTeacher ? "/admin/teacher-strikes" : "/admin/parent-strikes",
  });

  if (isTeacher) {
    await createNotification({
      recipientId: who.teacherId,
      recipientRole: R.TEACHER,
      type: T.TEACHER_STRIKE_RECORDED,
      title: "Repeat strikes: warning",
      message: `You now have ${hit.count} strikes in one cycle of "${who.courseTitle}". Admin has been alerted and may review your account.`,
      link: "/teacher/classes",
    });
  } else {
    await createNotification({
      recipientId: who.parentId,
      recipientRole: R.PARENT,
      type: T.PARENT_STRIKE_RECORDED,
      title: "Repeat missed classes: warning",
      message: `${who.studentName} has now missed ${hit.count} classes in one cycle of "${who.courseTitle}". Missed classes after the first count as done. Admin has been alerted.`,
      link: "/parent/calendar",
    });
  }
}

/** Patch 6B: the parent picked a new date for a held class. Patch 10: or one held for teacher leave. */
export function notifyNewDatePicked(sessionId: string, options: { forLeave?: boolean } = {}) {
  return safe("new date picked", async () => {
    const session = await loadSessionNoticeContext(sessionId);
    if (!session) return;

    const courseTitle = session.enrollment.course.courseTitle || "the course";

    await createNotification({
      recipientId: session.teacherId,
      recipientRole: R.TEACHER,
      type: T.SESSION_NEW_DATE_PICKED,
      title: options.forLeave ? "New date for a class moved by your leave" : "New date for a missed class",
      message: options.forLeave
        ? `The "${courseTitle}" class with ${displayName(session.student)} that fell on your leave is now on ${sessionWhen(session)}.`
        : `The missed "${courseTitle}" class with ${displayName(session.student)} is now on ${sessionWhen(session)}.`,
      link: `/teacher/classes/${sessionId}/start`,
    });
  });
}

/** Patch 6B: the cycle ended with no new date, so the held class counts. */
export function notifyHeldClassCounted(sessionId: string) {
  return safe("held class counted", async () => {
    const session = await loadSessionNoticeContext(sessionId);
    if (!session) return;

    const courseTitle = session.enrollment.course.courseTitle || "the course";

    await createNotification({
      recipientId: session.parentId,
      recipientRole: R.PARENT,
      type: T.SESSION_STUDENT_NO_SHOW,
      title: "Missed class counted",
      message: `No new date was picked for the missed "${courseTitle}" class before the cycle ended, so it counts as done.`,
      link: `/parent/classes/${sessionId}/join`,
    });
  });
}

/** Patch 6C: no new date was picked in time, so the held class was cancelled. */
export function notifyHeldClassCancelled(sessionId: string) {
  return safe("held class cancelled", async () => {
    const session = await loadSessionNoticeContext(sessionId);
    if (!session) return;

    const courseTitle = session.enrollment.course.courseTitle || "the course";
    const studentName = displayName(session.student);

    await createNotification({
      recipientId: session.parentId,
      recipientRole: R.PARENT,
      type: T.SESSION_TEACHER_NO_SHOW,
      title: "Class cancelled",
      message: `No new date was picked for the "${courseTitle}" class nobody joined, so it is cancelled. You are still charged for it and the teacher is not paid.`,
      link: "/parent/calendar",
    });

    await createNotification({
      recipientId: session.teacherId,
      recipientRole: R.TEACHER,
      type: T.SESSION_STUDENT_NO_SHOW,
      title: "Class cancelled",
      message: `No new date was picked for the "${courseTitle}" class with ${studentName}, so it is cancelled. It does not count, so you are not paid for it.`,
      link: "/teacher/calendar",
    });
  });
}

export interface LeaveShiftNotice {
  enrollmentId: string;
  /** `toEnd`: moved to the end of a weekly plan (Patch 9). */
  moved: { from: Date; to: Date; toEnd?: boolean }[];
  /** Classes that could not be moved inside the 45-day window and were excused. */
  excused: Date[];
  /** Patch 10: hand-picked-dates classes held for the parent to pick a new date. */
  held?: { from: Date; lastDay: CalendarDate }[];
  /** Patch 11: the parent's own leave moved these (default: the teacher's). */
  byParent?: boolean;
}
/** Tells a parent which of their classes moved because the teacher's leave was approved. */
export function notifySessionsMovedForLeave(notice: LeaveShiftNotice) {
  return safe("sessions moved for leave", async () => {
    const e = await loadEnrollmentContext(notice.enrollmentId);
    if (!e) return;

    const courseTitle = e.course.courseTitle || "your course";
    const teacherName = displayName(e.teacher);
    const parts: string[] = [];

    if (notice.moved.length > 0) {
      // Patch 9: every change is listed, none summarised as "and more".
      const shown = notice.moved
        .map((m) => `${formatPlatformTime(m.from, true)} to ${formatPlatformTime(m.to, true)}`)
        .join("; ");

      parts.push(`Moved: ${shown}.`);

      if (notice.moved.some((m) => m.toEnd)) {
        parts.push("Classes on your weekly schedule move to the end of it, on the same day and time.");
      }
    }

    if (notice.excused.length > 0) {
      const shown = notice.excused
        .map((d) => formatPlatformTime(d, true))
        .join("; ");

      parts.push(
        `No free slot fit inside this cycle's 45-day window, so these are excused (not counted, not held against you). We will look for make-up slots after the leave: ${shown}.`,
      );
    }

    // Patch 10: a hand-picked-dates cycle — the parent picks the new dates.
    const held = notice.held ?? [];

    if (held.length > 0) {
      const shown = held.map((h) => formatPlatformTime(h.from, true)).join("; ");

      parts.push(
        `Please pick a new date for ${held.length === 1 ? "this class" : "these classes"}: ${shown}. Pick any free date at the same time of day, on or before ${formatDayMonth(held[0].lastDay)}. Until you do, ${held.length === 1 ? "it stays" : "they stay"} pending and we will remind you.`,
      );
    }

    if (parts.length === 0) return;

    await createNotification({
      recipientId: e.parentId,
      recipientRole: R.PARENT,
      type: T.SESSION_MOVED_FOR_LEAVE,
      title:
        held.length > 0
          ? `Pick new dates for ${notice.byParent ? "your leave" : "teacher leave"}`
          : `Classes moved for ${notice.byParent ? "your leave" : "teacher leave"}`,
      message: `${notice.byParent ? "Your leave is saved" : `${teacherName} is on approved leave`}, so some "${courseTitle}" classes changed. ${parts.join(" ")}`,
      link: held.length > 0 ? "/parent/my-classes" : "/parent/calendar",
    });
  });
}
/** Patch 11: tells the teacher which classes a parent's leave changed. */
export function notifyParentLeaveToTeacher(
  notice: LeaveShiftNotice & {
    teacherId: string;
    leaveStart: CalendarDate;
    leaveEnd: CalendarDate;
  },
) {
  return safe("parent leave teacher notice", async () => {
    const e = await loadEnrollmentContext(notice.enrollmentId);
    if (!e) return;

    const enrollment = await prisma.enrollment.findUnique({
      where: { id: notice.enrollmentId },
      select: { student: { select: { firstName: true, visibleName: true } } },
    });

    const courseTitle = e.course.courseTitle || "your course";
    const studentName = enrollment ? displayName(enrollment.student) : "Your student";
    const parts: string[] = [];

    if (notice.moved.length > 0) {
      const shown = notice.moved
        .map((m) => `${formatPlatformTime(m.from, true)} to ${formatPlatformTime(m.to, true)}`)
        .join("; ");
      parts.push(`Moved: ${shown}.`);
    }

    const held = notice.held ?? [];

    if (held.length > 0) {
      const shown = held.map((h) => formatPlatformTime(h.from, true)).join("; ");
      parts.push(`Waiting for the parent's new date: ${shown}.`);
    }

    if (notice.excused.length > 0) {
      const shown = notice.excused.map((d) => formatPlatformTime(d, true)).join("; ");
      parts.push(`Excused (no free slot): ${shown}.`);
    }

    if (parts.length === 0) return;

    await createNotification({
      recipientId: notice.teacherId,
      recipientRole: R.TEACHER,
      type: T.SESSION_MOVED_FOR_LEAVE,
      title: "Classes changed for a student's leave",
      message: `${studentName} is on leave ${formatDayMonth(notice.leaveStart)} to ${formatDayMonth(notice.leaveEnd)}, so some "${courseTitle}" classes changed. ${parts.join(" ")}`,
      link: "/teacher/calendar",
    });
  });
}

/** Patch 10: a leave was approved and some classes now wait for the parents' new dates — flag for Admin. */
export function notifyLeaveHoldAdminFlag(input: {
  teacherId: string;
  count: number;
  leaveStart: CalendarDate;
  leaveEnd: CalendarDate;
  /** Patch 11: the parent's leave holds them. */
  byParent?: boolean;
}) {
  return safe("leave hold admin flag", async () => {
    const teacher = await prisma.teacher.findUnique({
      where: { id: input.teacherId },
      select: { firstName: true, lastName: true, visibleName: true },
    });

    await notifyAllAdmins({
      type: T.SESSION_MOVED_FOR_LEAVE,
      title: "Classes waiting for parents' new dates",
      message: `${input.count} ${input.count === 1 ? "class" : "classes"} of ${teacher ? displayName(teacher) : "a teacher"} (${input.byParent ? "student's" : "teacher's"} leave ${formatDayMonth(input.leaveStart)} to ${formatDayMonth(input.leaveEnd)}) ${input.count === 1 ? "is" : "are"} pending until the parent picks a new date within 45 days.`,
      link: input.byParent ? "/admin/activity-logs" : "/admin/leave-requests",
    });
  });
}

/** Patch 10: reminder to the parent of a class held for teacher leave; Admin is flagged when time is nearly up. */
export function notifyLeaveHoldReminder(
  sessionId: string,
  input: { daysLeft: number; lastDay: CalendarDate; flagAdmin: boolean },
) {
  return safe("leave hold reminder", async () => {
    const session = await loadSessionNoticeContext(sessionId);
    if (!session) return;

    const courseTitle = session.enrollment.course.courseTitle || "the course";
    const left =
      input.daysLeft <= 0
        ? "today is the last day"
        : `${input.daysLeft} ${input.daysLeft === 1 ? "day" : "days"} left`;

    await createNotification({
      recipientId: session.parentId,
      recipientRole: R.PARENT,
      type: T.SESSION_MOVED_FOR_LEAVE,
      title: "Pick a new date for your class",
      message: `The ${sessionWhen(session)} "${courseTitle}" class is waiting for a new date because of the ${session.heldForParentLeaveId ? "student's" : "teacher's"} leave (${left}). Pick any free date at the same time of day, on or before ${formatDayMonth(input.lastDay)}, or the class is excused.`,
      link: `/parent/classes/${sessionId}/join`,
    });

    if (input.flagAdmin) {
      await notifyAllAdmins({
        type: T.SESSION_MOVED_FOR_LEAVE,
        title: "Parent hasn't picked a new date",
        message: `The ${sessionWhen(session)} "${courseTitle}" class (${displayName(session.student)} with ${displayName(session.teacher)}) is still waiting for a new date after the ${session.heldForParentLeaveId ? "student's" : "teacher's"} leave (${left}).`,
        link: session.heldForParentLeaveId ? "/admin/activity-logs" : "/admin/leave-requests",
      });
    }
  });
}

/** Patch 10: no new date was picked in time, so the held class is excused. */
export function notifyLeaveHoldExcused(sessionId: string) {
  return safe("leave hold excused", async () => {
    const session = await loadSessionNoticeContext(sessionId);
    if (!session) return;

    const courseTitle = session.enrollment.course.courseTitle || "the course";

    await createNotification({
      recipientId: session.parentId,
      recipientRole: R.PARENT,
      type: T.SESSION_MOVED_FOR_LEAVE,
      title: "Class excused",
      message: `No new date was picked for the ${sessionWhen(session)} "${courseTitle}" class, so it is excused (${session.heldForParentLeaveId ? "student" : "teacher"} leave). It isn't held against you, and we will look for a make-up slot after the leave.`,
      link: "/parent/calendar",
    });

    await notifyAllAdmins({
      type: T.SESSION_MOVED_FOR_LEAVE,
      title: "Leave class excused: no date picked",
      message: `The ${sessionWhen(session)} "${courseTitle}" class (${displayName(session.student)} with ${displayName(session.teacher)}) was excused because the parent didn't pick a new date in time.`,
      link: session.heldForParentLeaveId ? "/admin/activity-logs" : "/admin/leave-requests",
    });
  });
}

// ---------------------------------------------------------------------------
// After-class and disputes (Part 2A)
// ---------------------------------------------------------------------------

async function loadSessionNoticeContext(sessionId: string) {
  return prisma.classSession.findUnique({
    where: { id: sessionId },
    select: {
      parentId: true,
      teacherId: true,
      startsAt: true,
      scheduledDate: true,
      heldForParentLeaveId: true,
      enrollment: { select: { course: { select: { courseTitle: true } } } },
      student: { select: { firstName: true, visibleName: true } },
      teacher: { select: { firstName: true, lastName: true, visibleName: true } },
    },
  });
}
function sessionWhen(session: { startsAt: Date | null; scheduledDate: Date }) {
  return session.startsAt
    ? formatPlatformTime(session.startsAt, true)
    : session.scheduledDate.toISOString().slice(0, 10);
}
/** A parent reported a problem — every Admin gets it in their queue. */
export function notifySessionOutcomeReported(sessionId: string) {
  return safe("session outcome reported", async () => {
    const session = await loadSessionNoticeContext(sessionId);
    if (!session) return;

    const courseTitle = session.enrollment.course.courseTitle || "the course";

    await notifyAllAdmins({
      type: T.SESSION_OUTCOME_REPORTED,
      title: "Class outcome reported",
      message: `A parent reported a problem with the ${sessionWhen(session)} class for "${courseTitle}" (${displayName(session.student)} with ${displayName(session.teacher)}).`,
      link: "/admin/session-reviews",
    });
  });
}
/** Both joined for under half the class — Admin has to decide. */
export function notifySessionNeedsReview(sessionId: string) {
  return safe("session needs review", async () => {
    const session = await loadSessionNoticeContext(sessionId);
    if (!session) return;

    const courseTitle = session.enrollment.course.courseTitle || "the course";

    await notifyAllAdmins({
      type: T.SESSION_NEEDS_REVIEW,
      title: "Class needs review",
      message: `The ${sessionWhen(session)} class for "${courseTitle}" (${displayName(session.student)} with ${displayName(session.teacher)}) ran for under half its time and needs an outcome.`,
      link: "/admin/session-reviews",
    });
  });
}
export interface SessionOutcomeDecidedNotice {
  sessionId: string;
  /** Plain-English outcome, e.g. "Completed". */
  outcomeLabel: string;
  changed: boolean;
  kind: "DECISION" | "OVERRIDE";
}
/** Admin decided (or overrode) an outcome — tell the parent and the teacher. */
export function notifySessionOutcomeDecided(notice: SessionOutcomeDecidedNotice) {
  return safe("session outcome decided", async () => {
    const session = await loadSessionNoticeContext(notice.sessionId);
    if (!session) return;

    const courseTitle = session.enrollment.course.courseTitle || "the course";
    const when = sessionWhen(session);

    const result = notice.changed
      ? `An Admin reviewed it and recorded it as: ${notice.outcomeLabel}.`
      : `An Admin reviewed it and the recorded outcome (${notice.outcomeLabel}) stands.`;

    const title = notice.kind === "OVERRIDE" ? "Class outcome changed" : "Class reviewed";

    await createNotification({
      recipientId: session.parentId,
      recipientRole: R.PARENT,
      type: T.SESSION_OUTCOME_DECIDED,
      title,
      message: `The ${when} class for "${courseTitle}": ${result}`,
      link: `/parent/classes/${notice.sessionId}/join`,
    });

    await createNotification({
      recipientId: session.teacherId,
      recipientRole: R.TEACHER,
      type: T.SESSION_OUTCOME_DECIDED,
      title,
      message: `The ${when} class for "${courseTitle}" (${displayName(session.student)}): ${result}`,
      link: `/teacher/classes/${notice.sessionId}/start`,
    });
  });
}
