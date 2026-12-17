import "server-only";

import { calendarDateToDate, todayInPlatformTz } from "@/lib/platformTime";
import { GroupContinuationDecision, type Prisma } from "@prisma/client";

/**
 * Extra course filter for every list a Parent or visitor browses: leaves out
 * groups the Teacher has closed, and groups whose end date has passed.
 * Ordinary courses are unaffected. Combine with the APPROVED status filter.
 */
export function openForSignupWhere(now: Date = new Date()): Prisma.CourseWhereInput {
  const today = calendarDateToDate(todayInPlatformTz(now));

  return {
    groupContinuations: { none: { decision: GroupContinuationDecision.CLOSE } },
    OR: [{ groupEndDate: null }, { groupEndDate: { gte: today } }],
  };
}
