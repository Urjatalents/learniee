import {
    createNotification,
    notifyAllAdmins
} from "@/features/shared/server/notification.service";
import { prisma } from "@/lib/prisma";
import "server-only";
import { R, T, displayName, loadEnrollmentContext, safe } from './shared';

// ---------------------------------------------------------------------------
// Enrollment lifecycle
// ---------------------------------------------------------------------------

export function notifyEnrollmentCreated(enrollmentId: string) {
  return safe("enrollment created", async () => {
    const e = await loadEnrollmentContext(enrollmentId);
    if (!e) return;

    const studentName = displayName({ firstName: e.student.firstName, visibleName: e.student.visibleName });
    const courseTitle = e.course.courseTitle || "your course";

    await createNotification({
      recipientId: e.parentId,
      recipientRole: R.PARENT,
      type: T.ENROLLMENT_CREATED,
      title: "Enrolled successfully",
      message: `${studentName}'s enrollment in "${courseTitle}" is confirmed — waiting on the teacher's review.`,
      link: "/parent/enrollments",
    });

    await createNotification({
      recipientId: e.teacherId,
      recipientRole: R.TEACHER,
      type: T.ENROLLMENT_CREATED,
      title: "New enrollment to review",
      message: `${studentName} just enrolled in "${courseTitle}" — review it to continue.`,
      link: "/teacher/enrollments",
    });
  });
}
export function notifyEnrollmentTeacherApproved(enrollmentId: string) {
  return safe("enrollment teacher-approved", async () => {
    const e = await loadEnrollmentContext(enrollmentId);
    if (!e) return;

    const courseTitle = e.course.courseTitle || "your course";

    await createNotification({
      recipientId: e.parentId,
      recipientRole: R.PARENT,
      type: T.ENROLLMENT_TEACHER_APPROVED,
      title: "Teacher approved your enrollment",
      message: `Your enrollment in "${courseTitle}" was approved and is now waiting on final approval.`,
      link: "/parent/enrollments",
    });

    await notifyAllAdmins({
      type: T.ENROLLMENT_TEACHER_APPROVED,
      title: "Enrollment awaiting your approval",
      message: `An enrollment in "${courseTitle}" has cleared Teacher review and needs Admin approval.`,
      link: "/admin/enrollments",
    });
  });
}
/** Teacher tapped "Discuss a change" — tell the Parent to check the chat. */
export function notifyEnrollmentChangeDiscussion(enrollmentId: string) {
  return safe("enrollment change discussion", async () => {
    const e = await loadEnrollmentContext(enrollmentId);
    if (!e) return;

    const room = await prisma.chatRoom.findUnique({
      where: { enrollmentId },
      select: { id: true },
    });
    const courseTitle = e.course.courseTitle || "your course";

    await createNotification({
      recipientId: e.parentId,
      recipientRole: R.PARENT,
      type: T.ENROLLMENT_CHANGE_DISCUSSION,
      title: "Teacher wants to discuss a date/time change",
      message: `${displayName(e.teacher)} would like to talk about the date or time for "${courseTitle}". Open the chat — a proposal will follow within 48 hours.`,
      link: room ? `/parent/chat/${room.id}` : "/parent/my-classes",
    });
  });
}
export function notifyEnrollmentRevisionProposed(enrollmentId: string, note: string) {
  return safe("enrollment revision proposed", async () => {
    const e = await loadEnrollmentContext(enrollmentId);
    if (!e) return;

    const courseTitle = e.course.courseTitle || "your course";
    const teacherName = displayName(e.teacher);

    await createNotification({
      recipientId: e.parentId,
      recipientRole: R.PARENT,
      type: T.ENROLLMENT_REVISION_PROPOSED,
      title: "Teacher proposed a new date/time",
      message: `${teacherName} proposed a new date/time for "${courseTitle}": ${note.slice(0, 140)} Accept or Decline within 48 hours.`,
      link: "/parent/enrollments",
    });
  });
}
export function notifyEnrollmentRevisionConfirmed(enrollmentId: string) {
  return safe("enrollment revision confirmed", async () => {
    const e = await loadEnrollmentContext(enrollmentId);
    if (!e) return;

    const courseTitle = e.course.courseTitle || "the enrollment";

    await createNotification({
      recipientId: e.teacherId,
      recipientRole: R.TEACHER,
      type: T.ENROLLMENT_REVISION_CONFIRMED,
      title: "Parent accepted your change",
      message: `The parent accepted your new date/time for "${courseTitle}" — it's now with Admin.`,
      link: "/teacher/enrollments",
    });

    await notifyAllAdmins({
      type: T.ENROLLMENT_REVISION_CONFIRMED,
      title: "Date/time changed — approval needed",
      message: `The date/time of an enrollment in "${courseTitle}" was changed and the parent accepted. It needs Admin approval (old vs new is on the card).`,
      link: "/admin/enrollments",
    });
  });
}
export function notifyEnrollmentRevisionDeclined(enrollmentId: string) {
  return safe("enrollment revision declined", async () => {
    const e = await loadEnrollmentContext(enrollmentId);
    if (!e) return;

    const courseTitle = e.course.courseTitle || "the enrollment";

    await createNotification({
      recipientId: e.teacherId,
      recipientRole: R.TEACHER,
      type: T.ENROLLMENT_REVISION_DECLINED,
      title: "Parent declined your change",
      message: `The parent declined your proposed date/time for "${courseTitle}" — the enrollment is cancelled and the parent was refunded to their wallet.`,
      link: "/teacher/enrollments",
    });
  });
}
export function notifyEnrollmentRejected(
  enrollmentId: string,
  rejectedBy: "TEACHER" | "ADMIN",
  /** Rupees already credited to the Parent's Wallet (Teacher rejects only). */
  refundedAmount = 0,
) {
  return safe("enrollment rejected", async () => {
    const e = await loadEnrollmentContext(enrollmentId);
    if (!e) return;

    const courseTitle = e.course.courseTitle || "your enrollment";
    const by = rejectedBy === "TEACHER" ? "the teacher" : "an admin";

    await createNotification({
      recipientId: e.parentId,
      recipientRole: R.PARENT,
      type: T.ENROLLMENT_REJECTED,
      title: "Enrollment rejected",
      message: `Your enrollment in "${courseTitle}" was rejected by ${by}.${
        refundedAmount > 0
          ? ` ₹${refundedAmount.toLocaleString("en-IN")} has been added to your wallet.`
          : ""
      }`,
      link: "/parent/enrollments",
    });

    if (rejectedBy === "ADMIN") {
      await createNotification({
        recipientId: e.teacherId,
        recipientRole: R.TEACHER,
        type: T.ENROLLMENT_REJECTED,
        title: "Enrollment rejected by Admin",
        message: `Admin rejected the enrollment in "${courseTitle}" you'd already approved.`,
        link: "/teacher/enrollments",
      });
    }
  });
}
export function notifyEnrollmentTimedOut(enrollmentId: string, refundedAmount: number) {
  return safe("enrollment timed out", async () => {
    const e = await loadEnrollmentContext(enrollmentId);
    if (!e) return;

    const courseTitle = e.course.courseTitle || "your enrollment";
    const refundText =
      refundedAmount > 0
        ? ` ₹${refundedAmount.toLocaleString("en-IN")} has been added to your wallet.`
        : "";

    await createNotification({
      recipientId: e.parentId,
      recipientRole: R.PARENT,
      type: T.GENERIC,
      title: "Enrollment cancelled — not approved in time",
      message: `Your enrollment in "${courseTitle}" was not approved in time and has been cancelled.${refundText}`,
      link: "/parent/wallet",
    });

    await createNotification({
      recipientId: e.teacherId,
      recipientRole: R.TEACHER,
      type: T.GENERIC,
      title: "Enrollment cancelled — not approved in time",
      message: `An enrollment in "${courseTitle}" was cancelled because it was not approved in time.`,
      link: "/teacher/enrollments",
    });
  });
}
/** 48 h passed with no Teacher proposal (TEACHER) or no Parent answer (PARENT): cancelled + refunded. */
export function notifyEnrollmentChangeExpired(
  enrollmentId: string,
  refundedAmount: number,
  side: "TEACHER" | "PARENT",
) {
  return safe("enrollment change expired", async () => {
    const e = await loadEnrollmentContext(enrollmentId);
    if (!e) return;

    const courseTitle = e.course.courseTitle || "your enrollment";
    const refundText =
      refundedAmount > 0
        ? ` ₹${refundedAmount.toLocaleString("en-IN")} has been added to your wallet.`
        : "";

    await createNotification({
      recipientId: e.parentId,
      recipientRole: R.PARENT,
      type: T.ENROLLMENT_CHANGE_EXPIRED,
      title: "Enrollment cancelled — date/time change timed out",
      message:
        side === "TEACHER"
          ? `The teacher didn't send a new date and time for "${courseTitle}" within 48 hours, so it was cancelled.${refundText}`
          : `You didn't answer the proposed date/time for "${courseTitle}" within 48 hours, so it was cancelled.${refundText}`,
      link: "/parent/wallet",
    });

    await createNotification({
      recipientId: e.teacherId,
      recipientRole: R.TEACHER,
      type: T.ENROLLMENT_CHANGE_EXPIRED,
      title: "Enrollment cancelled — date/time change timed out",
      message:
        side === "TEACHER"
          ? `You didn't submit a new date and time for "${courseTitle}" within 48 hours, so the enrollment was cancelled and refunded.`
          : `The parent didn't answer your proposed date/time for "${courseTitle}" within 48 hours, so the enrollment was cancelled and refunded.`,
      link: "/teacher/requests",
    });
  });
}
export function notifyEnrollmentActivated(enrollmentId: string) {
  return safe("enrollment activated", async () => {
    const e = await loadEnrollmentContext(enrollmentId);
    if (!e) return;

    const courseTitle = e.course.courseTitle || "your course";
    const studentName = displayName({ firstName: e.student.firstName, visibleName: e.student.visibleName });

    await createNotification({
      recipientId: e.parentId,
      recipientRole: R.PARENT,
      type: T.ENROLLMENT_ACTIVATED,
      title: "Enrollment is now active",
      message: `${studentName}'s enrollment in "${courseTitle}" is fully approved — classes will be scheduled.`,
      link: "/parent/enrollments",
    });

    await createNotification({
      recipientId: e.teacherId,
      recipientRole: R.TEACHER,
      type: T.ENROLLMENT_ACTIVATED,
      title: "Enrollment is now active",
      message: `The enrollment for ${studentName} in "${courseTitle}" is active — classes have been scheduled.`,
      link: "/teacher/enrollments",
    });
  });
}
export function notifyEnrollmentLapsed(enrollmentId: string) {
  return safe("enrollment auto-lapsed", async () => {
    const e = await loadEnrollmentContext(enrollmentId);
    if (!e) return;

    const courseTitle = e.course.courseTitle || "your course";
    const studentName = displayName({ firstName: e.student.firstName, visibleName: e.student.visibleName });

    await createNotification({
      recipientId: e.parentId,
      recipientRole: R.PARENT,
      type: T.ENROLLMENT_LAPSED,
      title: "Enrollment marked as lapsed",
      message: `${studentName}'s enrollment in "${courseTitle}" was marked lapsed after 45 days with no class conducted. Contact the teacher or Admin to resume.`,
      link: "/parent/enrollments",
    });

    await createNotification({
      recipientId: e.teacherId,
      recipientRole: R.TEACHER,
      type: T.ENROLLMENT_LAPSED,
      title: "Enrollment marked as lapsed",
      message: `The enrollment for ${studentName} in "${courseTitle}" was marked lapsed after 45 days with no class conducted.`,
      link: "/teacher/enrollments",
    });

    await notifyAllAdmins({
      type: T.ENROLLMENT_LAPSED,
      title: "Enrollment auto-lapsed",
      message: `${studentName}'s enrollment in "${courseTitle}" auto-lapsed after 45 days with no class conducted.`,
      link: "/admin/enrollments",
    });
  });
}
