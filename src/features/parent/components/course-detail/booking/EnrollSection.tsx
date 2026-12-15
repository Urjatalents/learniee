"use client";

import { useEffect, useMemo, useState } from "react";

import CustomDatePicker from "@/features/shared/components/CustomDatePicker";
import { useTeacherFreeMonth } from "@/features/parent/hooks/useTeacherAvailability";
import {
  availableWeekdays,
  commonStartTimes,
  fitsAvailability,
  formatTime12,
  type AvailabilitySlot,
} from "@/features/shared/utils/availability";
import { parseDateKey, todayInPlatformTz, toDateKey, weekdayOf } from "@/lib/platformTime";
import { WEEKDAY_LABELS } from "@/features/shared/utils/weekdays";
import { formatCycleSummary } from "@/features/shared/utils/cyclePlan";
import EnrollStep from "./EnrollStep";
import PayActions from "./PayActions";
import type { useEnrollment } from "./useEnrollment";

interface Props {
  enroll: ReturnType<typeof useEnrollment>;
  studentsLoading: boolean;
  studentCount: number;
  availability: AvailabilitySlot[];
  availabilityLoading: boolean;
  /** Needed to look up the teacher's real free time on each class date (leave, demos, other classes). */
  teacherId: string;
  /** Session length in minutes (from the course) — a class must fit inside a slot. */
  sessionLengthMinutes: number;
}

const PLANS = [
  { value: "WEEKDAYS", title: "Weekly", hint: "Same days every week" },
  { value: "DATES", title: "Exact dates", hint: "Any dates in the month" },
] as const;

const NEXT_BTN =
  "mt-3 w-full rounded-full bg-violet-50 px-4 py-2 text-sm font-bold text-brand-dark hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-40";

/**
 * Enrollment in four steps: plan → dates → time → pay. There is no
 * start-date step: the cycle starts on the first selected class date.
 * One enrollment is one monthly cycle; the session count and total are
 * always recalculated server-side in enrollment.service.ts.
 */
export default function EnrollSection({
  enroll,
  studentsLoading,
  studentCount,
  availability,
  availabilityLoading,
  teacherId,
  sessionLengthMinutes,
}: Props) {
  const [openStep, setOpenStep] = useState<1 | 2 | 3 | 4>(1);
  const {
    scheduleMode,
    setScheduleMode,
    customDates,
    toggleCustomDate,
    clearCustomDates,
    scheduleReady,
    pickerStartDate,
    startInPast,
    scheduleDays,
    effectiveScheduleDays,
    toggleScheduleDay,
    scheduleTime,
    setScheduleTime,
    ratePerSession,
    cyclePlan,
    planProblem,
    pricePreview,
    enrolling,
  } = enroll;

  const openWeekdays = availableWeekdays(availability);
  const noAvailability = !availabilityLoading && openWeekdays.length === 0;

  // The actual class dates of the plan being built (empty until days are picked).
  const classDateKeys = useMemo(
    () => (cyclePlan ? cyclePlan.sessionDates.map(toDateKey) : []),
    [cyclePlan],
  );
  // A cycle spans at most two calendar months: load the teacher's real free
  // time for both (it already accounts for leave, demos and booked classes).
  const fallbackMonth = toDateKey(todayInPlatformTz()).slice(0, 7);
  const firstMonth = classDateKeys[0]?.slice(0, 7) ?? fallbackMonth;
  const lastMonth = classDateKeys[classDateKeys.length - 1]?.slice(0, 7) ?? firstMonth;
  const freeFirst = useTeacherFreeMonth(teacherId, firstMonth);
  const freeLast = useTeacherFreeMonth(teacherId, lastMonth);

  // Only times the teacher can teach on EVERY chosen day AND on every actual
  // class date. A time the teacher is busy or on leave for on even one date is hidden.
  const weeklyTimes = commonStartTimes(availability, effectiveScheduleDays, sessionLengthMinutes);
  const freeByDate = { ...freeFirst.days, ...freeLast.days };
  const validTimes = weeklyTimes.filter((time) =>
    classDateKeys.every((key) => {
      const daySlots = freeByDate[key];
      const date = parseDateKey(key);
      // Month not loaded yet (or failed): the weekly check above still applies.
      if (!daySlots || !date) return true;
      return fitsAvailability(daySlots, weekdayOf(date), time, sessionLengthMinutes);
    }),
  );
  const validTimesKey = validTimes.join(",");

  // A chosen time that stops being valid (days changed) is cleared.
  useEffect(() => {
    if (scheduleTime && !validTimesKey.split(",").includes(scheduleTime)) {
      setScheduleTime("");
    }
  }, [validTimesKey, scheduleTime, setScheduleTime]);

  const timeGroups = [
    { label: "Morning", times: validTimes.filter((t) => t < "12:00") },
    { label: "Afternoon", times: validTimes.filter((t) => t >= "12:00" && t < "17:00") },
    { label: "Evening", times: validTimes.filter((t) => t >= "17:00") },
  ].filter((g) => g.times.length > 0);

  // In "exact dates" mode a too-short selection is fixed in the Dates step.
  const datesProblem = scheduleMode === "DATES" ? planProblem : null;
  const datesDone = scheduleReady && !datesProblem && !startInPast && !!cyclePlan && !planProblem;
  const timeDone = datesDone && !!scheduleTime;
  // Never leave a later step open once an earlier answer stops being valid.
  const step: 1 | 2 | 3 | 4 =
    openStep >= 3 && !datesDone ? 2 : openStep === 4 && !timeDone ? 3 : openStep;

  const chosenDays =
    scheduleMode === "DATES"
      ? `${customDates.length} date${customDates.length === 1 ? "" : "s"}`
      : [...scheduleDays].sort((a, b) => a - b).map((d) => WEEKDAY_LABELS[d]).join(", ");

  if (noAvailability) {
    return (
      <p className="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2">
        This teacher hasn&apos;t set their availability yet, so enrollment isn&apos;t open right now. Please check back
        soon.
      </p>
    );
  }

  return (
    <div>
      <EnrollStep
        number={1}
        title="Plan"
        summary={PLANS.find((p) => p.value === scheduleMode)?.title}
        open={step === 1}
        done={!!scheduleMode}
        onOpen={() => setOpenStep(1)}
      >
        <div className="grid grid-cols-2 gap-2">
          {PLANS.map((option) => {
            const active = scheduleMode === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setScheduleMode(option.value);
                  setOpenStep(2);
                }}
                className={`rounded-2xl border-2 px-3 py-3 text-left transition-colors ${
                  active ? "border-brand bg-violet-50" : "border-violet-100 bg-white hover:border-brand/40"
                }`}
              >
                <span className="block text-sm font-bold text-gray-800">{option.title}</span>
                <span className="block text-[11px] text-gray-500 mt-0.5">{option.hint}</span>
              </button>
            );
          })}
        </div>
        {ratePerSession && (
          <p className="mt-2 text-xs text-gray-500">₹{ratePerSession.toLocaleString("en-IN")} per session</p>
        )}
      </EnrollStep>

      <EnrollStep
        number={2}
        title="Dates"
        summary={datesDone ? chosenDays : undefined}
        open={step === 2}
        done={datesDone}
        onOpen={() => setOpenStep(2)}
      >
        <div className="mb-3 rounded-xl border border-amber-100 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
          <p className="font-bold">Check the teacher&apos;s calendar first</p>
          <p>
            Look at the availability calendar on this page before you choose. The teacher may be
            busy or on leave on some dates, and the dates you pick decide which class times you can
            choose in the next step.
          </p>
        </div>

        {!scheduleMode ? (
          <p className="text-xs text-gray-500">Choose a plan in step 1 first.</p>
        ) : scheduleMode === "WEEKDAYS" ? (
          <div className="grid grid-cols-7 gap-1">
            {WEEKDAY_LABELS.map((label, day) => {
              const active = scheduleDays.includes(day);
              const closed = !availabilityLoading && !openWeekdays.includes(day);
              return (
                <button
                  key={label}
                  type="button"
                  disabled={closed}
                  aria-pressed={active}
                  title={closed ? "Teacher isn't available on this day" : undefined}
                  onClick={() => toggleScheduleDay(day)}
                  className={`rounded-lg border py-2 text-xs font-bold transition-colors ${
                    active
                      ? "bg-brand text-white border-brand"
                      : closed
                        ? "bg-gray-50 text-gray-300 border-gray-100 cursor-not-allowed"
                        : "bg-white text-gray-600 border-violet-100 hover:border-brand/40"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        ) : (
          <>
            <CustomDatePicker
              startDateKey={pickerStartDate}
              selected={customDates}
              onToggle={toggleCustomDate}
              onClear={clearCustomDates}
            />
            {datesProblem && <p className="mt-1 text-xs text-red-600">{datesProblem}</p>}
          </>
        )}

        {scheduleReady && startInPast && (
          <p className="mt-2 text-xs text-red-600">The first class can&apos;t be in the past. Pick later days.</p>
        )}
        {scheduleReady && !startInPast && planProblem && <p className="mt-2 text-xs text-red-600">{planProblem}</p>}

        <button type="button" onClick={() => setOpenStep(3)} disabled={!datesDone} className={NEXT_BTN}>
          Continue
        </button>
      </EnrollStep>

      <EnrollStep
        number={3}
        title="Time"
        summary={timeDone ? `${formatTime12(scheduleTime)} IST` : undefined}
        open={step === 3}
        done={timeDone}
        disabled={!datesDone}
        onOpen={() => setOpenStep(3)}
      >
        {!datesDone ? (
          <p className="text-xs text-gray-400">Pick your dates first to see the free times.</p>
        ) : availabilityLoading ? (
          <p className="text-xs text-gray-400">Loading the teacher&apos;s timings…</p>
        ) : validTimes.length === 0 ? (
          <p className="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2">
            The teacher has no common free time on all your chosen dates. Go back and remove a date or
            try different ones.
          </p>
        ) : (
          <div className="space-y-2.5">
            <p className="text-xs text-gray-500">
              Only times when the teacher is free on every chosen date are shown.
            </p>
            {timeGroups.map((group) => (
              <div key={group.label}>
                <p className="text-[11px] font-semibold text-gray-400 mb-1">{group.label} (IST)</p>
                <div className="flex flex-wrap gap-1.5">
                  {group.times.map((t) => {
                    const active = scheduleTime === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setScheduleTime(t)}
                        className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors ${
                          active
                            ? "bg-brand text-white border-brand"
                            : "bg-white text-gray-600 border-violet-100 hover:border-brand/50"
                        }`}
                      >
                        {formatTime12(t)}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        <button type="button" onClick={() => setOpenStep(4)} disabled={!timeDone} className={NEXT_BTN}>
          Continue
        </button>
      </EnrollStep>

      <EnrollStep
        number={4}
        title="Pay"
        summary={pricePreview ? `₹${pricePreview.totalAmount.toLocaleString("en-IN")}` : undefined}
        open={step === 4}
        done={false}
        disabled={!timeDone}
        onOpen={() => setOpenStep(4)}
      >
        {cyclePlan && pricePreview && ratePerSession && (
          <div className="mb-3 rounded-xl bg-violet-50 px-3 py-2.5 text-xs text-gray-600">
            <p className="font-bold text-gray-800">{formatCycleSummary(cyclePlan)}</p>
            <p>
              {pricePreview.sessionCount} × ₹{ratePerSession.toLocaleString("en-IN")} ={" "}
              <span className="font-bold text-gray-800">₹{pricePreview.totalAmount.toLocaleString("en-IN")}</span>
            </p>
          </div>
        )}
        <PayActions
          enroll={enroll}
          total={pricePreview?.totalAmount ?? null}
          action="Enroll"
          disabled={enrolling || studentsLoading || studentCount === 0 || !timeDone}
        />
      </EnrollStep>
    </div>
  );
}
