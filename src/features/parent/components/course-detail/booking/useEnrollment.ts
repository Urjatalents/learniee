"use client";

import { announcePaymentCancelled } from "@/lib/paymentCancelled";
import { useMemo, useState } from "react";

import { askPaymentMethod } from "@/lib/askPaymentMethod";
import { openRazorpayCheckout } from "@/lib/loadRazorpayCheckout";
import {
  buildCyclePlan,
  getCyclePlanProblem,
  priceForSessions,
  weekdaysOfDateKeys,
  type PlanType,
} from "@/features/shared/utils/cyclePlan";
import { toggleWeekday } from "@/features/shared/utils/weekdays";
import { resolveGroupStartDate, type GroupBookingInfo } from "@/features/courses/utils/groupClass";
import { addDays, parseDateKey, toDateKey, todayInPlatformTz, weekdayOf } from "@/lib/platformTime";
import { useWalletBalance } from "@/features/parent/hooks/useWalletBalance";

/**
 * How the parent picks class days (both are one monthly cycle, paid up front):
 *   WEEKDAYS = "Classes weekly" — pick weekdays; they repeat every week for the whole month.
 *   DATES    = "Complete month plan" — pick the exact dates, any mix, across the month.
 */
export type ScheduleMode = "WEEKDAYS" | "DATES";

// Both options are a monthly cycle. The old week-by-week plan is no
// longer offered when booking (existing WEEKLY enrollments keep working).
const planType: PlanType = "MONTHLY";

interface Args {
  price: string | null;
  selectedStudentId: string;
  teacherId: string;
  courseId: string;
  subject: string | null;
  /**
   * Group class: the teacher fixes the weekdays, time, price and (for a
   * time-bound group) the start date, so the parent only picks a child
   * (and, for an open group, a start date).
   */
  group?: GroupBookingInfo | null;
}

/** Cycle plan form state, the client-side price preview and the paid enrollment flow. */
export function useEnrollment({
  price,
  selectedStudentId,
  teacherId,
  courseId,
  subject,
  group = null,
}: Args) {
  // Enroll — separate from the demo-booking state above since a
  // parent may enroll without booking another demo first (they
  // might already be past their demos for this teacher/subject).
  // Base for the cycle start ("YYYY-MM-DD", platform timezone) — defaults to
  // today. There is no start-date picker for a normal course: the real start
  // is worked out below as the first selected class date. A group class (open
  // group) still lets the parent choose its start date.
  const [baseDate, setStartDate] = useState(() => {
    const today = todayInPlatformTz();

    if (!group) return toDateKey(today);

    // Group: the first start the group's joining rule allows. If it can't
    // be worked out (e.g. the group has ended) the booking panel says so.
    const first = resolveGroupStartDate({
      mode: group.mode,
      joinMode: group.joinMode,
      groupStartDate: group.startDate,
      groupEndDate: group.endDate,
      requested: null,
      today,
      days: group.days,
      registrationEnd: group.regEndDate,
    });

    if (first.ok) return first.startKey;

    return group.mode === "TIME_BOUND" && group.startDate ? group.startDate : toDateKey(today);
  });
  // Recurring weekly schedule — required before enrolling so the
  // teacher/parent calendar can actually show something real.
  // Nothing is pre-selected: the parent chooses a plan themselves (group classes always repeat weekdays).
  const [scheduleModeState, setScheduleMode] = useState<ScheduleMode | null>(null);
  // A group class always repeats the teacher's weekdays.
  const scheduleMode: ScheduleMode | null = group ? "WEEKDAYS" : scheduleModeState;
  const [scheduleDays, setScheduleDays] = useState<number[]>([]);
  const [customDates, setCustomDates] = useState<string[]>([]);
  const [scheduleTimeState, setScheduleTime] = useState("");
  const scheduleTime = group ? group.time : scheduleTimeState;
  const [enrolling, setEnrolling] = useState(false);
  const [enrollError, setEnrollError] = useState("");
  const [enrollSuccess, setEnrollSuccess] = useState<string | null>(null);
  const [enrollChatRoomId, setEnrollChatRoomId] = useState<string | null>(null);
  const { balance: walletBalance, reload: reloadWallet } = useWalletBalance();

  // Client-side preview only — the authoritative calculation always
  // happens server-side in enrollment.service.ts, using this same
  // `buildCyclePlan()`. Rate is a PER-SESSION rate.
  const ratePerSession = price ? Number(price) : null;
  const minStartDate = toDateKey(todayInPlatformTz());

  // The "exact dates" picker offers one month from the base date.
  const cycleWindow = useMemo(
    () => (baseDate ? buildCyclePlan(baseDate, [], planType) : null),
    [baseDate],
  );

  // Picked dates that fall inside that month.
  const activeCustomDates = useMemo(() => {
    if (scheduleMode !== "DATES" || !cycleWindow) return [];

    const first = toDateKey(cycleWindow.startDate);
    const last = toDateKey(cycleWindow.endDate);

    return customDates.filter((key) => key >= first && key <= last).sort();
  }, [scheduleMode, cycleWindow, customDates]);

  // The cycle starts on the first selected class date: the earliest picked
  // date ("exact dates"), or the first chosen weekday on/after the base date
  // ("weekly"). Group classes keep the date the parent / teacher set.
  const startDate = useMemo(() => {
    if (group || !baseDate) return baseDate;

    if (scheduleMode === "DATES") return activeCustomDates[0] ?? baseDate;

    const base = parseDateKey(baseDate);

    if (!base || scheduleDays.length === 0) return baseDate;

    for (let offset = 0; offset < 7; offset += 1) {
      const candidate = addDays(base, offset);

      if (scheduleDays.includes(weekdayOf(candidate))) return toDateKey(candidate);
    }

    return baseDate;
  }, [group, baseDate, scheduleMode, activeCustomDates, scheduleDays]);
  const startInPast = !!startDate && startDate < minStartDate;

  const effectiveScheduleDays = group
    ? group.days
    : scheduleMode === "DATES"
      ? weekdaysOfDateKeys(activeCustomDates)
      : scheduleDays;
  const scheduleReady = group
    ? true
    : scheduleMode === "DATES"
      ? activeCustomDates.length > 0
      : scheduleMode === "WEEKDAYS" && scheduleDays.length > 0;

  const cyclePlan = useMemo(() => {
    if (!startDate) return null;

    // A one-time group ends on the teacher's end date, so a mid-way joiner's
    // cycle stops there and is priced for the classes left only.
    if (group) return buildCyclePlan(startDate, group.days, planType, [], group.endDate);

    if (scheduleMode === "DATES") {
      return activeCustomDates.length > 0
        ? buildCyclePlan(startDate, [], planType, activeCustomDates)
        : null;
    }

    return scheduleMode === "WEEKDAYS" && scheduleDays.length > 0
      ? buildCyclePlan(startDate, scheduleDays, planType)
      : null;
  }, [startDate, group, scheduleMode, scheduleDays, activeCustomDates]);
  const planProblem = cyclePlan ? getCyclePlanProblem(cyclePlan) : null;

  const pricePreview = useMemo(() => {
    if (!cyclePlan || planProblem) return null;

    // Group classes are charged per session, like any course.
    if (group) {
      return {
        sessionCount: cyclePlan.sessionCount,
        totalAmount: priceForSessions(group.pricePerSession, cyclePlan.sessionCount),
      };
    }

    if (!ratePerSession) return null;

    return {
      sessionCount: cyclePlan.sessionCount,
      totalAmount: priceForSessions(ratePerSession, cyclePlan.sessionCount),
    };
  }, [ratePerSession, cyclePlan, planProblem, group]);

  function toggleScheduleDay(day: number) {
    setScheduleDays((current) => toggleWeekday(current, day));
  }

  /**
   * A time picked on the course availability calendar. The same time on
   * another day adds that weekday; a new time starts the selection again.
   */
  function pickSlot(dateKey: string, day: number, time: string) {
    setScheduleMode("WEEKDAYS");

    if (time === scheduleTimeState && scheduleDays.length > 0) {
      setScheduleDays((current) =>
        current.includes(day) ? current : toggleWeekday(current, day),
      );
      if (dateKey < baseDate) setStartDate(dateKey);
      return;
    }

    setScheduleDays([day]);
    setScheduleTime(time);
    setStartDate(dateKey);
  }

  function toggleCustomDate(dateKey: string) {
    setCustomDates((current) =>
      current.includes(dateKey)
        ? current.filter((key) => key !== dateKey)
        : [...current, dateKey].sort(),
    );
  }

  /** Fields shared by the order, verify and wallet requests. */
  function schedulePayload() {
    return {
      planType,
      cycleStartDate: startDate,
      scheduleDays: effectiveScheduleDays,
      scheduleTime,
      // Exact dates only for the "Complete month plan"; the server derives
      // the weekdays from them and prices/creates exactly these sessions.
      ...(scheduleMode === "DATES" ? { customDates: activeCustomDates } : {}),
    };
  }

  /** Shared by the card and wallet flows. Returns an error message, or null when OK. */
  function getEnrollProblem(): string | null {
    if (!selectedStudentId) return "Pick which child this enrollment is for.";

    if (!scheduleMode) return "Choose a plan first: weekly days or exact dates.";

    if (!scheduleReady || !scheduleTime) {
      return scheduleMode === "DATES"
        ? "Pick the dates and what time classes should happen."
        : "Pick which days and what time classes should happen.";
    }

    if (!startDate || startInPast) return "The first class can't be in the past. Pick later days.";

    if (!cyclePlan || planProblem) return planProblem ?? "Pick a valid schedule.";

    return null;
  }

  /** Card flow. With `useWallet`, the Wallet pays what it can and the card pays the rest (06 #44). */
  async function runCardEnrollment(useWallet: boolean) {
    const problem = getEnrollProblem();

    if (problem) {
      setEnrollError(problem);
      return;
    }

    setEnrolling(true);
    setEnrollError("");
    setEnrollSuccess(null);

    try {
      const payload = {
        studentId: selectedStudentId,
        teacherId,
        courseId,
        subject,
        ...schedulePayload(),
      };

      // UPI adds a transaction charge, so ask BEFORE the order is created.
      const total = pricePreview?.totalAmount ?? 0;
      const cardBase = useWallet ? Math.max(total - (walletBalance ?? 0), 1) : total;
      const paymentMethod = await askPaymentMethod({ baseAmount: cardBase });

      if (!paymentMethod) {
        announcePaymentCancelled();
        return;
      }

      const orderRes = await fetch("/api/parent/enrollments/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, useWallet, paymentMethod }),
      });

      const orderData = await orderRes.json();

      if (!orderRes.ok) {
        throw new Error(orderData.error || "Failed to start payment.");
      }

      const result = await openRazorpayCheckout({
        orderId: orderData.orderId,
        amount: orderData.amount,
        currency: orderData.currency,
        keyId: orderData.keyId,
        paymentMethod,
        name: "Learnie",
        description:
          `Enrollment — ₹${orderData.pricing.totalAmount.toLocaleString("en-IN")}` +
          (orderData.pricing.walletAmount > 0
            ? ` (₹${Number(orderData.pricing.walletAmount).toLocaleString("en-IN")} from wallet)`
            : ""),
      });

      if (!result) {
        announcePaymentCancelled();
        return;
      }

      const verifyRes = await fetch("/api/parent/enrollments/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          razorpayOrderId: result.razorpay_order_id,
          razorpayPaymentId: result.razorpay_payment_id,
          razorpaySignature: result.razorpay_signature,
        }),
      });

      const verifyData = await verifyRes.json();

      if (!verifyRes.ok) {
        throw new Error(verifyData.error || "Payment succeeded but enrollment could not be confirmed — contact support.");
      }

      setEnrollSuccess(
        group
          ? "Payment successful! Your child's seat in the group is reserved. The teacher approves the enrollment shortly, and your group classes start from the first class date."
          : "Payment successful! Your enrollment is on its way — you can connect with your teacher over chat any time.",
      );
      setEnrollChatRoomId(verifyData.enrollment?.chatRoom?.id ?? null);
      reloadWallet();
    } catch (err) {
      setEnrollError(err instanceof Error ? err.message : "Failed to enroll.");
    } finally {
      setEnrolling(false);
    }
  }

  const handleEnroll = () => runCardEnrollment(false);
  const handleEnrollPartWallet = () => runCardEnrollment(true);

  /**
   * Pays the whole price from the Wallet balance (06 #44). `requestId` makes a
   * double click / retry safe on the server.
   */
  async function handleEnrollWithWallet() {
    const problem = getEnrollProblem();

    if (problem) {
      setEnrollError(problem);
      return;
    }

    setEnrolling(true);
    setEnrollError("");
    setEnrollSuccess(null);

    try {
      const res = await fetch("/api/parent/enrollments/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: crypto.randomUUID(),
          studentId: selectedStudentId,
          teacherId,
          courseId,
          subject,
          ...schedulePayload(),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to pay from your wallet.");
      }

      setEnrollSuccess(
        group
          ? "Paid from your wallet! Your child's seat in the group is reserved. The teacher approves the enrollment shortly, and your group classes start from the first class date."
          : "Paid from your wallet! Your enrollment is on its way — you can connect with your teacher over chat any time.",
      );
      setEnrollChatRoomId(data.enrollment?.chatRoom?.id ?? null);
      reloadWallet();
    } catch (err) {
      setEnrollError(err instanceof Error ? err.message : "Failed to pay from your wallet.");
    } finally {
      setEnrolling(false);
    }
  }

  return {
    scheduleMode,
    setScheduleMode,
    customDates: activeCustomDates,
    toggleCustomDate,
    clearCustomDates: () => setCustomDates([]),
    scheduleReady,
    startDate,
    /** Start of the month the "exact dates" picker shows. */
    pickerStartDate: baseDate,
    setStartDate,
    minStartDate,
    startInPast,
    scheduleDays,
    effectiveScheduleDays,
    toggleScheduleDay,
    pickSlot,
    scheduleTime,
    setScheduleTime,
    ratePerSession,
    cyclePlan,
    planProblem,
    pricePreview,
    enrolling,
    enrollError,
    enrollSuccess,
    clearEnrollSuccess: () => setEnrollSuccess(null),
    enrollChatRoomId,
    handleEnroll,
    handleEnrollWithWallet,
    handleEnrollPartWallet,
    walletBalance,
  };
}
