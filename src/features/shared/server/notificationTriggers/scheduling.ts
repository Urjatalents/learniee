import {
    createNotification,
    notifyAllAdmins
} from "@/features/shared/server/notification.service";
import { prisma } from "@/lib/prisma";
import "server-only";
import { R, T, displayName, safe } from './shared';

// ---------------------------------------------------------------------------
// Demo bookings
// ---------------------------------------------------------------------------

export function notifyDemoBooked(bookingId: string) {
  return safe("demo booked", async () => {
    const booking = await prisma.demoBooking.findUnique({
      where: { id: bookingId },
      select: {
        parentId: true,
        teacherId: true,
        scheduledAt: true,
        student: { select: { firstName: true, visibleName: true } },
        course: { select: { courseTitle: true } },
      },
    });
    if (!booking) return;

    const courseTitle = booking.course.courseTitle || "a course";
    const studentName = displayName({
      firstName: booking.student.firstName,
      visibleName: booking.student.visibleName,
    });
    const dateLabel = booking.scheduledAt
      ? booking.scheduledAt.toLocaleString("en-IN", {
          day: "numeric",
          month: "short",
          hour: "numeric",
          minute: "2-digit",
        })
      : "soon";

    await createNotification({
      recipientId: booking.parentId,
      recipientRole: R.PARENT,
      type: T.DEMO_BOOKED,
      title: "Demo booked",
      message: `Demo for "${courseTitle}" is booked for ${dateLabel}. The join link appears on the Free Demo page 10 minutes before.`,
      link: "/parent/free-demo",
    });

    await createNotification({
      recipientId: booking.teacherId,
      recipientRole: R.TEACHER,
      type: T.DEMO_BOOKED,
      title: "New demo booking",
      message: `${studentName} booked a demo for "${courseTitle}" on ${dateLabel}.`,
      link: "/teacher/demo",
    });
  });
}
// ---------------------------------------------------------------------------
// Reschedule requests
// ---------------------------------------------------------------------------

export function notifyReschedulePropose(requestId: string) {
  return safe("reschedule proposed", async () => {
    const request = await prisma.rescheduleRequest.findUnique({
      where: { id: requestId },
      select: {
        requestedBy: true,
        parentId: true,
        teacherId: true,
        proposedDate: true,
        proposedTime: true,
        enrollment: { select: { course: { select: { courseTitle: true } } } },
      },
    });
    if (!request) return;

    const courseTitle = request.enrollment.course.courseTitle || "the class";
    const dateLabel = request.proposedDate.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
    });
    const timeLabel = request.proposedTime ? ` at ${request.proposedTime}` : "";

    const recipientId = request.requestedBy === "PARENT" ? request.teacherId : request.parentId;
    const recipientRole = request.requestedBy === "PARENT" ? R.TEACHER : R.PARENT;
    const proposer = request.requestedBy === "PARENT" ? "The parent" : "The teacher";

    await createNotification({
      recipientId,
      recipientRole,
      type: T.RESCHEDULE_PROPOSED,
      title: "Reschedule requested",
      message: `${proposer} proposed moving your "${courseTitle}" class to ${dateLabel}${timeLabel}.`,
      link: recipientRole === R.TEACHER ? "/teacher/reschedule" : "/parent/reschedule",
    });
  });
}
export function notifyRescheduleResponded(requestId: string, approved: boolean) {
  return safe("reschedule responded", async () => {
    const request = await prisma.rescheduleRequest.findUnique({
      where: { id: requestId },
      select: {
        requestedBy: true,
        parentId: true,
        teacherId: true,
        enrollment: { select: { course: { select: { courseTitle: true } } } },
      },
    });
    if (!request) return;

    const courseTitle = request.enrollment.course.courseTitle || "the class";

    // Notify whichever side originally proposed the move.
    const recipientId = request.requestedBy === "PARENT" ? request.parentId : request.teacherId;
    const recipientRole = request.requestedBy === "PARENT" ? R.PARENT : R.TEACHER;

    await createNotification({
      recipientId,
      recipientRole,
      type: approved ? T.RESCHEDULE_APPROVED : T.RESCHEDULE_REJECTED,
      title: approved ? "Reschedule approved" : "Reschedule rejected",
      message: approved
        ? `Your requested reschedule for "${courseTitle}" was approved.`
        : `Your requested reschedule for "${courseTitle}" was rejected.`,
      link: recipientRole === R.TEACHER ? "/teacher/reschedule" : "/parent/reschedule",
    });
  });
}
/**
 * Group class: the teacher moved the whole group's class at once, so there is
 * nothing for the parent to approve — they are just told the new time.
 * Reuses RESCHEDULE_APPROVED so no enum migration is needed.
 */
export function notifyGroupClassMoved(requestId: string) {
  return safe("group class moved", async () => {
    const request = await prisma.rescheduleRequest.findUnique({
      where: { id: requestId },
      select: {
        parentId: true,
        classSessionId: true,
        originalScheduledDate: true,
        originalScheduledTime: true,
        proposedDate: true,
        proposedTime: true,
        enrollment: { select: { course: { select: { courseTitle: true } } } },
      },
    });
    if (!request) return;

    const courseTitle = request.enrollment.course.courseTitle || "the class";
    const dayLabel = (d: Date) =>
      d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
    const dateLabel = dayLabel(request.proposedDate);
    const timeLabel = request.proposedTime ? ` at ${request.proposedTime}` : "";
    const wasLabel = `${dayLabel(request.originalScheduledDate)}${
      request.originalScheduledTime ? ` at ${request.originalScheduledTime}` : ""
    }`;

    await createNotification({
      recipientId: request.parentId,
      recipientRole: R.PARENT,
      type: T.RESCHEDULE_APPROVED,
      title: "Group class rescheduled",
      message: `The teacher moved the "${courseTitle}" group class from ${wasLabel} to ${dateLabel}${timeLabel}. The join link is on the class page.`,
      link: `/parent/classes/${request.classSessionId}/join`,
    });
  });
}
/**
 * Phase 1.2 / 1.3: a pending request was closed by the system
 * (expired at class start, or cancelled because the teacher's leave
 * was approved). Both parties are told; reuses RESCHEDULE_REJECTED so
 * no enum migration is needed.
 */
export function notifyRescheduleClosed(
  requestId: string,
  reason: "EXPIRED" | "TEACHER_LEAVE" | "PARENT_LEAVE",
) {
  return safe("reschedule closed", async () => {
    const request = await prisma.rescheduleRequest.findUnique({
      where: { id: requestId },
      select: {
        parentId: true,
        teacherId: true,
        enrollment: { select: { course: { select: { courseTitle: true } } } },
      },
    });
    if (!request) return;

    const courseTitle = request.enrollment.course.courseTitle || "the class";
    const message =
      reason === "EXPIRED"
        ? `The reschedule request for "${courseTitle}" got no response before the class started, so it was closed. The original time stands.`
        : `The reschedule request for "${courseTitle}" was closed because of ${reason === "PARENT_LEAVE" ? "the student's leave" : "the teacher's approved leave"}. Any class affected will be moved or you'll be notified.`;

    await createNotification({
      recipientId: request.parentId,
      recipientRole: R.PARENT,
      type: T.RESCHEDULE_REJECTED,
      title: "Reschedule request closed",
      message,
      link: "/parent/reschedule",
    });

    await createNotification({
      recipientId: request.teacherId,
      recipientRole: R.TEACHER,
      type: T.RESCHEDULE_REJECTED,
      title: "Reschedule request closed",
      message,
      link: "/teacher/reschedule",
    });
  });
}
// ---------------------------------------------------------------------------
// Leave requests
// ---------------------------------------------------------------------------

export function notifyLeaveRequestSubmitted(teacherId: string, emergency = false) {
  return safe("leave request submitted", async () => {
    const teacher = await prisma.teacher.findUnique({
      where: { id: teacherId },
      select: { firstName: true, lastName: true, visibleName: true },
    });
    if (!teacher) return;

    await notifyAllAdmins({
      type: T.LEAVE_REQUEST_SUBMITTED,
      title: emergency ? "Emergency leave request" : "New leave request",
      message: emergency
        ? `${displayName(teacher)} submitted a leave request starting in under 24 hours. Please review it soon.`
        : `${displayName(teacher)} submitted a leave request for review.`,
      link: "/admin/leave-requests",
    });
  });
}
export function notifyLeaveRequestResponded(teacherId: string, approved: boolean) {
  return safe("leave request responded", async () => {
    await createNotification({
      recipientId: teacherId,
      recipientRole: R.TEACHER,
      type: approved ? T.LEAVE_REQUEST_APPROVED : T.LEAVE_REQUEST_REJECTED,
      title: approved ? "Leave request approved" : "Leave request rejected",
      message: approved
        ? "Your leave request was approved by Admin."
        : "Your leave request was rejected by Admin.",
      link: "/teacher/leave",
    });
  });
}

/**
 * Patch 12: a parent asked for leave for a child — tell every Admin. Reuses
 * LEAVE_REQUEST_SUBMITTED (no new enum value needed).
 */
export function notifyParentLeaveSubmitted(input: { studentName: string; emergency: boolean }) {
  return safe("parent leave submitted", async () => {
    await notifyAllAdmins({
      type: T.LEAVE_REQUEST_SUBMITTED,
      title: input.emergency ? "Emergency student leave request" : "New student leave request",
      message: input.emergency
        ? `A parent requested leave for ${input.studentName} starting in under 24 hours. Please review it soon.`
        : `A parent requested leave for ${input.studentName}. Please review it.`,
      link: "/admin/leave-requests?tab=parents",
    });
  });
}

/** Patch 12: Admin decided a parent's leave request — tell the parent. */
export function notifyParentLeaveResponded(input: {
  parentId: string;
  studentName: string;
  approved: boolean;
  adminNote?: string | null;
}) {
  return safe("parent leave responded", async () => {
    const note = input.adminNote?.trim();

    await createNotification({
      recipientId: input.parentId,
      recipientRole: R.PARENT,
      type: input.approved ? T.LEAVE_REQUEST_APPROVED : T.LEAVE_REQUEST_REJECTED,
      title: input.approved ? "Leave approved" : "Leave request rejected",
      message: input.approved
        ? `Leave for ${input.studentName} was approved. Their classes in those dates are being moved.`
        : `Leave for ${input.studentName} was not approved, so their classes stay as scheduled.${note ? ` Note from Admin: ${note}` : ""}`,
      link: "/parent/reschedule?tab=leave",
    });
  });
}

/**
 * The side that proposed a reschedule withdrew it before it was answered —
 * tell the other side so a request they were about to answer does not
 * silently vanish. Reuses RESCHEDULE_REJECTED (no new enum value needed).
 */
export function notifyRescheduleCancelled(requestId: string) {
  return safe("reschedule cancelled", async () => {
    const request = await prisma.rescheduleRequest.findUnique({
      where: { id: requestId },
      select: {
        requestedBy: true,
        parentId: true,
        teacherId: true,
        enrollment: { select: { course: { select: { courseTitle: true } } } },
      },
    });
    if (!request) return;

    const courseTitle = request.enrollment.course.courseTitle || "the class";

    // Tell whoever the request was addressed to (the other side).
    const toTeacher = request.requestedBy === "PARENT";
    const recipientId = toTeacher ? request.teacherId : request.parentId;
    const recipientRole = toTeacher ? R.TEACHER : R.PARENT;
    const proposer = toTeacher ? "The parent" : "The teacher";

    await createNotification({
      recipientId,
      recipientRole,
      type: T.RESCHEDULE_REJECTED,
      title: "Reschedule request cancelled",
      message: `${proposer} cancelled the proposed reschedule for "${courseTitle}".`,
      link: toTeacher ? "/teacher/reschedule" : "/parent/reschedule",
    });
  });
}
