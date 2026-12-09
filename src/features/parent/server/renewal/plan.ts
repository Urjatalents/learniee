import {
    buildCyclePlan,
    getCyclePlanProblem,
    normalizeCustomDateKeys,
    priceForSessions,
    shiftCustomDateKeys,
    weekdaysOfDateKeys,
} from "@/features/shared/utils/cyclePlan";
import {
    isInternationalParent,
    priceWithInternationalSurcharge,
} from "@/lib/internationalPayments";
import { isGroupType } from "@/features/courses/utils/groupClass";
import { GROUP_HOLD_MESSAGES } from "@/features/courses/utils/groupContinue";
import { getGroupRenewalHold } from "@/features/shared/server/groupContinue.service";
import { SESSION_POLICY } from "@/lib/platformConfig";
import {
    addDays,
    compareDates,
    dateToCalendarDate,
    isValidTimeOfDay,
    toDateKey,
    todayInPlatformTz,
    type CalendarDate
} from "@/lib/platformTime";
import { prisma } from "@/lib/prisma";
import {
    EnrollmentStatus,
    type Enrollment,
    type Prisma
} from "@prisma/client";
import { SlotConflictError, assertSlotFree } from "@/features/shared/server/bookingHold.service";
import "server-only";

/**
 * Money and Renewal, Part 2B §2 — a cycle-model Enrollment only
 * keeps going because the parent renews it, one month at a time. No
 * re-approval: renewal reuses the schedule/rate already approved for
 * this Enrollment (optionally with a different set of weekdays/time
 * for the next cycle only), so it skips straight to payment, the
 * same way the ORIGINAL booking already skips repricing on every
 * Teacher revision.
 *
 * Mirrors `enrollment.service.ts`'s order/verify split exactly:
 * `createRenewalOrder` writes nothing, the chosen schedule and cycle
 * number travel in the Razorpay order's `notes`, and
 * `verifyRenewalPayment` re-derives pricing from those notes (never
 * the client's resent body) before writing anything. Idempotent on
 * `razorpayOrderId` via the Invoice's unique constraint, same
 * pattern as `verifyEnrollmentPayment`.
 *
 * Webhook reconciliation: a renewal whose tab closes right after
 * paying is picked up by `reconcileRenewalFromWebhook()` (see
 * `renewal/webhook.ts`), which shares `applyPaidRenewal()` with
 * `verifyRenewalPayment()` — so the next cycle is created whether or
 * not the browser ever calls `/renew/verify`.
 */

export class RenewalError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
export interface RenewalInput {
  scheduleDays?: number[];
  scheduleTime?: string;
  /**
   * Hand-picked class dates ("YYYY-MM-DD") for the next cycle. Only used
   * when the enrollment is on the "Complete month plan"; left out, the
   * previous cycle's dates are carried forward (same day-offsets).
   */
  customDates?: string[];
}
export interface RenewalPlan {
  enrollmentId: string;
  nextCycleNumber: number;
  scheduleDays: number[];
  scheduleTime: string;
  cycleStartKey: string;
  /** Hand-picked dates for the next cycle ("YYYY-MM-DD"); empty = repeating weekdays. */
  customDates: string[];
  sessionCount: number;
  ratePerSession: number;
  totalAmount: number;
  isInternationalPayment: boolean;
  internationalSurchargeAmount: number;
  /** 18% GST on the card-paid part of totalAmount. */
  gstAmount: number;
  amountPayable: number;
}
export async function loadRenewableEnrollment(enrollmentId: string, parentId: string) {
  const enrollment = await prisma.enrollment.findFirst({
    where: { id: enrollmentId, parentId },
    include: {
      cycles: { orderBy: { cycleNumber: "desc" }, take: 1 },
      parent: { select: { nriOrIndian: true, country: true } },
      course: { select: { subject: true, type: true, groupEndDate: true, groupDays: true, groupTime: true } },
    },
  });

  if (!enrollment) {
    throw new RenewalError("Enrollment not found.", 404);
  }

  if (enrollment.isLegacy) {
    throw new RenewalError(
      "This enrollment doesn't use the cycle model, so there's no Renew action for it.",
      409,
    );
  }

  if (enrollment.status !== EnrollmentStatus.ACTIVE) {
    throw new RenewalError(
      enrollment.status === EnrollmentStatus.COMPLETED
        ? "This enrollment has already ended — enroll again to continue."
        : "This enrollment isn't active, so it can't be renewed.",
      409,
    );
  }

  const latestCycle = enrollment.cycles[0];

  if (!latestCycle) {
    throw new RenewalError("This enrollment doesn't have a cycle to renew yet.", 409);
  }

  // A one-time group stops on the teacher's end date: once the current cycle
  // reaches it (always the case for a mid-way joiner) there is nothing to renew.
  const groupEnd = enrollment.course.groupEndDate;

  if (isGroupType(enrollment.course.type) && groupEnd && latestCycle.endDate >= groupEnd) {
    throw new RenewalError(
      "This group's classes end with the current cycle, so there is nothing to renew.",
      409,
    );
  }

  return { enrollment, latestCycle };
}
/**
 * Opens `SESSION_POLICY.renewalWindowDays` before the current
 * cycle's `endDate` (inclusive) and stays open indefinitely after —
 * until either a next cycle exists (renewed) or the cycle closes
 * with none and `enrollmentCompletion.service.ts` ends the
 * Enrollment. No upper bound here on purpose: closing is what
 * actually cuts renewal off, not a date check.
 */
export function renewalWindowOpensOn(cycleEndDate: Date): CalendarDate {
  return addDays(dateToCalendarDate(cycleEndDate), -(SESSION_POLICY.renewalWindowDays - 1));
}
export function isRenewalWindowOpen(cycleEndDate: Date, today: CalendarDate): boolean {
  return compareDates(today, renewalWindowOpensOn(cycleEndDate)) >= 0;
}
export async function buildRenewalPlan(
  enrollmentId: string,
  parentId: string,
  input: RenewalInput,
): Promise<RenewalPlan> {
  const { enrollment, latestCycle } = await loadRenewableEnrollment(enrollmentId, parentId);

  const today = todayInPlatformTz();

  if (!isRenewalWindowOpen(latestCycle.endDate, today)) {
    const opensOn = renewalWindowOpensOn(latestCycle.endDate);
    throw new RenewalError(
      `Renewal opens ${toDateKey(opensOn)} — ${SESSION_POLICY.renewalWindowDays} days before the current cycle ends.`,
      409,
    );
  }

  const isGroup = isGroupType(enrollment.course.type);

  // Recurring group: renewal opens only once the teacher has said the group
  // continues (current families get the first chance), and never if it closes.
  if (isGroup) {
    const hold = await getGroupRenewalHold(enrollment.courseId, latestCycle.endDate);

    if (hold) {
      throw new RenewalError(GROUP_HOLD_MESSAGES[hold], 409);
    }
  }

  const nextCycleNumber = latestCycle.cycleNumber + 1;

  const alreadyRenewed = await prisma.enrollmentCycle.findUnique({
    where: { enrollmentId_cycleNumber: { enrollmentId, cycleNumber: nextCycleNumber } },
    select: { id: true },
  });

  if (alreadyRenewed) {
    throw new RenewalError("This enrollment has already been renewed for its next cycle.", 409);
  }

  // Fixed start — the day after the current cycle ends. Only the
  // schedule (which weekdays / what time) is the parent's to change;
  // "only one month can be bought at a time" means the start date
  // isn't.
  const nextStartKey = toDateKey(addDays(dateToCalendarDate(latestCycle.endDate), 1));

  // "Complete month plan": the previous cycle used hand-picked dates, so
  // the next one does too. Dates the parent sent win; otherwise carry the
  // previous cycle's dates forward by the same day-offsets.
  const previousWasCustom = latestCycle.customDates.length > 0;
  let customDates: string[] = [];

  if (previousWasCustom) {
    const sent = normalizeCustomDateKeys(input.customDates);

    customDates =
      sent.length > 0
        ? sent
        : shiftCustomDateKeys(
            latestCycle.customDates.map((date) => toDateKey(dateToCalendarDate(date))),
            toDateKey(dateToCalendarDate(latestCycle.startDate)),
            nextStartKey,
            enrollment.planType,
          );

    if (customDates.length === 0) {
      throw new RenewalError("Pick the class dates for the next cycle.");
    }
  }

  // A group class fixes its own weekdays and time: every student of the group
  // must keep sharing the same class, so the parent can't change them.
  const groupDays = isGroup
    ? Array.from(new Set(enrollment.course.groupDays)).sort((a, b) => a - b)
    : [];
  const lockToGroup = groupDays.length > 0 && isValidTimeOfDay(enrollment.course.groupTime);

  const scheduleDays = lockToGroup
    ? groupDays
    : customDates.length > 0
      ? weekdaysOfDateKeys(customDates)
      : Array.from(new Set(input.scheduleDays ?? enrollment.scheduleDays)).sort(
          (a, b) => a - b,
        );

  if (
    scheduleDays.length === 0 ||
    scheduleDays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)
  ) {
    throw new RenewalError("Pick at least one day of the week for classes.");
  }

  const scheduleTime = lockToGroup
    ? (enrollment.course.groupTime as string)
    : input.scheduleTime?.trim() || enrollment.scheduleTime;

  if (!isValidTimeOfDay(scheduleTime)) {
    throw new RenewalError("Pick a valid class time (HH:mm).");
  }

  const plan = buildCyclePlan(
    nextStartKey,
    scheduleDays,
    enrollment.planType,
    customDates,
  );

  if (!plan) {
    throw new RenewalError("Couldn't work out the next cycle's dates — try again.");
  }

  const planProblem = getCyclePlanProblem(plan);

  if (planProblem) {
    throw new RenewalError(planProblem);
  }

  const ratePerSession = Number(enrollment.ratePerSession);
  const totalAmount = priceForSessions(ratePerSession, plan.sessionCount);

  const { isInternationalPayment, surchargeAmount, gstAmount, amountPayable } =
    priceWithInternationalSurcharge(
      totalAmount,
      enrollment.parent ? isInternationalParent(enrollment.parent) : false,
    );

  return {
    enrollmentId,
    nextCycleNumber,
    scheduleDays,
    scheduleTime,
    cycleStartKey: toDateKey(plan.startDate),
    customDates: plan.isCustom ? plan.sessionDates.map(toDateKey) : [],
    sessionCount: plan.sessionCount,
    ratePerSession,
    totalAmount,
    isInternationalPayment,
    internationalSurchargeAmount: surchargeAmount,
    gstAmount,
    amountPayable,
  };
}

/**
 * Booking hold (Patch 2): a renewal keeps the slot the enrollment already holds
 * with no check at all. Only when the parent MOVES to another weekday/time must
 * that new slot be free. Order creation and the wallet-only path call this;
 * verify / webhook never do (money is already taken).
 */
export async function assertRenewalSlotFree(
  db: Prisma.TransactionClient | typeof prisma,
  enrollment: Pick<
    Enrollment,
    "id" | "teacherId" | "courseId" | "scheduleDays" | "scheduleTime" | "sessionLengthMinutes"
  >,
  plan: Pick<RenewalPlan, "scheduleDays" | "scheduleTime">,
) {
  const sameDays =
    [...enrollment.scheduleDays].sort((a, b) => a - b).join(",") ===
    [...plan.scheduleDays].sort((a, b) => a - b).join(",");

  if (sameDays && enrollment.scheduleTime === plan.scheduleTime) return;

  try {
    await assertSlotFree(db, {
      teacherId: enrollment.teacherId,
      courseId: enrollment.courseId,
      scheduleDays: plan.scheduleDays,
      scheduleTime: plan.scheduleTime,
      lengthMinutes: enrollment.sessionLengthMinutes,
      excludeEnrollmentId: enrollment.id,
    });
  } catch (err) {
    if (err instanceof SlotConflictError) {
      throw new RenewalError(
        `${err.message} Keep your current time, or pick another one.`,
        409,
      );
    }

    throw err;
  }
}
