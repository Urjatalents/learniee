"use client";

import { useEffect, useState } from "react";

import CustomDatePicker from "@/features/shared/components/CustomDatePicker";
import {
  availableWeekdays,
  commonStartTimes,
  formatTime12,
  type AvailabilitySlot,
} from "@/features/shared/utils/availability";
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
  /** Session length in minutes (from the course) — a class must fit inside a slot. */
  sessionLengthMinutes: number;
}

const PLANS = [
  { value: "WEEKDAYS", title: "Weekly", hint: "Same days every week" },
  { value: "DATES", title: "Exact dates", hint: "Any dates in the month" },
] as const;

const formatDay = (key: string) =>
  new Date(`${key}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

const NEXT_BTN =
  "mt-3 w-full rounded-full bg-violet-50 px-4 py-2 text-sm font-bold text-brand-dark hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-40";

/**
 * Enrollment in four steps: plan → days and time → start date → pay.
 * One enrollment is one monthly cycle; the session count and total are
 * always recalculated server-side in enrollment.service.ts.
 */
export default function EnrollSection({
  enroll,
  studentsLoading,
  studentCount,
  availability,
  availabilityLoading,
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
    startDate,
    setStartDate,
    minStartDate,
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

  // Only times the teacher can teach on EVERY chosen day.
  const validTimes = commonStartTimes(
    availability,
    effectiveScheduleDays,
    sessionLengthMinutes,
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

  // In "exact dates" mode a too-short selection is fixed in step 2, not step 3.
  const datesProblem = scheduleMode === "DATES" ? planProblem : null;
  const daysDone = scheduleReady && !!scheduleTime && !datesProblem;
  const dateDone = !!startDate && !startInPast && !!cyclePlan && !planProblem;
  // Never leave "Pay" open once an earlier answer stops being valid.
  const step = openStep !== 4 ? openStep : !daysDone ? 2 : !dateDone ? 3 : 4;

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
        done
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
        title="Days and time"
        summary={daysDone ? `${chosenDays} · ${formatTime12(scheduleTime)} IST` : undefined}
        open={step === 2}
        done={daysDone}
        onOpen={() => setOpenStep(2)}
      >
        {scheduleMode === "WEEKDAYS" ? (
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
              startDateKey={startDate}
              selected={customDates}
              onToggle={toggleCustomDate}
              onClear={clearCustomDates}
            />
            <p className="text-[11px] text-gray-400">For later dates, change the start date in step 3.</p>
            {datesProblem && <p className="mt-1 text-xs text-red-600">{datesProblem}</p>}
          </>
        )}

        <div className="mt-3">
          {!scheduleReady ? (
            <p className="text-xs text-gray-400">Pick your days to see the free times.</p>
          ) : availabilityLoading ? (
            <p className="text-xs text-gray-400">Loading the teacher&apos;s timings…</p>
          ) : validTimes.length === 0 ? (
            <p className="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2">
              No time works on all these days. Remove a day or try others.
            </p>
          ) : (
            <div className="space-y-2.5">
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
        </div>

        <button type="button" onClick={() => setOpenStep(3)} disabled={!daysDone} className={NEXT_BTN}>
          Continue
        </button>
      </EnrollStep>

      <EnrollStep
        number={3}
        title="Start date"
        summary={startDate ? formatDay(startDate) : undefined}
        open={step === 3}
        done={dateDone && daysDone}
        onOpen={() => setOpenStep(3)}
      >
        <input
          type="date"
          aria-label="Start date"
          min={minStartDate}
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className="w-full text-sm border border-violet-100 rounded-xl px-3 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-brand/30"
        />
        {startInPast && <p className="mt-1 text-xs text-red-600">The start date can&apos;t be in the past.</p>}
        {!startInPast && planProblem && <p className="mt-1 text-xs text-red-600">{planProblem}</p>}
        <button
          type="button"
          onClick={() => setOpenStep(daysDone ? 4 : 2)}
          disabled={!startDate || startInPast || (daysDone && !dateDone)}
          className={NEXT_BTN}
        >
          Continue
        </button>
      </EnrollStep>

      <EnrollStep
        number={4}
        title="Pay"
        summary={pricePreview ? `₹${pricePreview.totalAmount.toLocaleString("en-IN")}` : undefined}
        open={step === 4}
        done={false}
        disabled={!daysDone || !dateDone}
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
          disabled={enrolling || studentsLoading || studentCount === 0 || !daysDone || !dateDone}
        />
      </EnrollStep>
    </div>
  );
}
