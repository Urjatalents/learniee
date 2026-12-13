import { createNotification } from "@/features/shared/server/notification.service";
import { formatPlatformTime } from "@/lib/platformTime";
import "server-only";
import { R, T, safe } from "./shared";

/**
 * Group waitlist (Patch 4C). Same contract as every trigger: never throws.
 */

/** A seat opened: the first parent in line has until `expiresAt` to enroll. */
export function notifyGroupWaitlistSeatOffered(args: {
  parentId: string;
  courseId: string;
  studentId: string;
  studentName: string;
  courseTitle: string | null;
  expiresAt: Date;
}) {
  return safe("group waitlist seat offered", async () => {
    const title = args.courseTitle || "the group class";

    await createNotification({
      recipientId: args.parentId,
      recipientRole: R.PARENT,
      type: T.GROUP_WAITLIST_SEAT_OFFERED,
      title: "A seat opened for your child",
      message: `A seat is free in "${title}" for ${args.studentName}. It is held for you until ${formatPlatformTime(args.expiresAt, true)} (IST) — enroll before then or it goes to the next parent in line.`,
      link: `/parent/courses/${args.courseId}?mode=enroll&studentId=${args.studentId}`,
    });
  });
}

/** The offer ran out without an enrollment; the parent is no longer on the waitlist. */
export function notifyGroupWaitlistOfferExpired(args: {
  parentId: string;
  courseId: string;
  studentName: string;
  courseTitle: string | null;
}) {
  return safe("group waitlist offer expired", async () => {
    const title = args.courseTitle || "the group class";

    await createNotification({
      recipientId: args.parentId,
      recipientRole: R.PARENT,
      type: T.GROUP_WAITLIST_OFFER_EXPIRED,
      title: "Your waitlist seat expired",
      message: `The seat held for ${args.studentName} in "${title}" was not taken in time and went to the next parent. You can join the waitlist again if there is room.`,
      link: `/parent/courses/${args.courseId}`,
    });
  });
}
