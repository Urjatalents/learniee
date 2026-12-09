"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import CustomDatePicker from "@/features/shared/components/CustomDatePicker";
import PdDialog from "@/features/shared/components/PdDialog";
import {
  availableWeekdays,
  commonStartTimes,
  daysOutsideAvailability,
  formatSlotRange,
  formatTime12,
  type AvailabilitySlot,
} from "@/features/shared/utils/availability";
import { shiftCustomDateKeys, weekdaysOfDateKeys, type PlanType } from "@/features/shared/utils/cyclePlan";
import { WEEKDAY_LABELS, WEEKDAY_LABELS_FULL, toggleWeekday } from "@/features/shared/utils/weekdays";
import {
  PD_BTN_PRI,
  PD_BTN_SEC,
  PD_INPUT,
  pillFilter,
} from "@/features/parent/components/courses/pdUi";
import { TD_TEXTAREA } from "@/features/teacher/components/my-classes/TeacherUi";
import { parseDateKey, weekdayOf } from "@/lib/platformTime";
import type { RevisionInput } from "@/features/teacher/components/enrollments/RevisionForm";
import { Field } from "./RequestsUi";

interface Props {
  isLegacy: boolean;
  /** The parent picked exact dates ("Complete month plan") instead of weekdays. */
  isCustomPlan: boolean;
  currentStartDate: string;
  currentCustomDates: string[];
  minStartDate: string;
  planType: PlanType;
  currentDays: number[];
  currentTime: string;
  lengthMinutes: number;
  /** A group has a fixed slot: keeping it unchanged is always allowed. */
  isGroup: boolean;
  serverError?: string;
  busy?: boolean;
  onSubmit: (input: RevisionInput) => void;
  onClose: () => void;
}

/** "Submit new date & time" (after "Discuss a change"): new start date and/or weekly schedule, plus a required note to the parent. */
export default function ProposeChangeDialog({
  isLegacy,
  isCustomPlan,
  currentStartDate,
  currentCustomDates,
  minStartDate,
  planType,
  currentDays,
  currentTime,
  lengthMinutes,
  isGroup,
  serverError,
  busy = false,
  onSubmit,
  onClose,
}: Props) {
  const [date, setDate] = useState("");
  const [days, setDays] = useState<number[]>(currentDays);
  const [time, setTime] = useState(currentTime);
  // null = still loading.
  const [slots, setSlots] = useState<AvailabilitySlot[] | null>(null);
  const [slotsError, setSlotsError] = useState("");
  const [sessions, setSessions] = useState("");
  const [customDates, setCustomDates] = useState<string[] | null>(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState("");

  // Custom plan: until the teacher edits, the parent's dates move with a new start date.
  const windowStart = date || currentStartDate;
  const shownDates =
    customDates ??
    (date && currentStartDate
      ? shiftCustomDateKeys(currentCustomDates, currentStartDate, date, planType)
      : currentCustomDates);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const res = await fetch("/api/teacher/availability", {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await res.json();

        if (!res.ok) throw new Error(data.error || "Failed to load availability.");

        setSlots(data.slots ?? []);
      } catch (err) {
        if (controller.signal.aborted) return;
        console.error(err);
        setSlotsError("We couldn’t load your availability. Close this and try again.");
      }
    }

    load();

    return () => controller.abort();
  }, []);

  const openDays = availableWeekdays(slots ?? []);
  const proposedDays = isCustomPlan ? weekdaysOfDateKeys(shownDates) : [...days].sort((a, b) => a - b);
  const timeOptions = commonStartTimes(slots ?? [], proposedDays, lengthMinutes);
  const unchangedGroupSlot =
    isGroup &&
    time === currentTime &&
    proposedDays.join(",") === [...currentDays].sort((a, b) => a - b).join(",");
  const outsideDays =
    slots && time ? daysOutsideAvailability(slots, proposedDays, time, lengthMinutes) : [];
  // Keeps a fitting current time selectable even if it isn't on the 30-minute grid.
  if (time && proposedDays.length > 0 && outsideDays.length === 0 && !timeOptions.includes(time)) {
    timeOptions.push(time);
    timeOptions.sort();
  }

  const noAvailability = slots !== null && slots.length === 0;

  let scheduleProblem = "";

  if (slots && !unchangedGroupSlot) {
    if (noAvailability) {
      scheduleProblem = "You haven’t set your weekly availability yet.";
    } else if (proposedDays.length === 0) {
      scheduleProblem = isCustomPlan ? "Pick at least one class date." : "Pick at least one day.";
    } else if (timeOptions.length === 0) {
      scheduleProblem = "No time in your availability works on all of these days. Change the days.";
    } else if (!time) {
      scheduleProblem = "Pick a class time.";
    } else if (outsideDays.length > 0) {
      scheduleProblem = `${formatTime12(time)} is outside your availability on ${outsideDays
        .map((d) => WEEKDAY_LABELS_FULL[d])
        .join(", ")}. Pick another time or remove those days.`;
    }
  }

  const blocked = !slots || !!scheduleProblem;

  function isDateUnavailable(key: string) {
    const parsed = parseDateKey(key);

    return !!slots && !!parsed && !openDays.includes(weekdayOf(parsed));
  }

  function toggleDate(key: string) {
    setCustomDates(
      shownDates.includes(key) ? shownDates.filter((k) => k !== key) : [...shownDates, key].sort(),
    );
  }

  function submit() {
    if (blocked) return;

    if (note.trim().length < 5) {
      setNoteError("Please explain the change.");
      return;
    }

    onSubmit({
      note: note.trim(),
      cycleStartDate: date || undefined,
      sessionsPerMonth: isLegacy && sessions ? Number(sessions) : undefined,
      scheduleDays: isCustomPlan ? undefined : proposedDays.length ? proposedDays : undefined,
      scheduleTime: time || undefined,
      // Only sent when the teacher changed the dates; otherwise the server keeps them.
      customDates: isCustomPlan && customDates ? customDates : undefined,
    });
  }

  return (
    <PdDialog
      title="Submit new date & time"
      onClose={onClose}
      footer={
        <>
          <button type="button" className={PD_BTN_SEC} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={PD_BTN_PRI} onClick={submit} disabled={busy || blocked}>
            {busy ? "Sending…" : "Send to parent"}
          </button>
        </>
      }
    >
      <p className="text-[13px] text-pd-ink3">
        Send one new start date and class time, inside your availability. The parent can only
        Accept or Decline, and has 48 hours to answer. The session count and price are recalculated
        (minimum {planType === "WEEKLY" ? "1 session" : "4 sessions"}). Times are IST.
      </p>

      {slotsError ? (
        <p role="alert" className="text-xs font-bold text-pd-red">
          {slotsError}
        </p>
      ) : !slots ? (
        <p className="text-[13px] text-pd-ink3">Loading your availability…</p>
      ) : (
        <div className="rounded-xl bg-pd-bg px-4 py-3 text-[13px] text-pd-ink2">
          <b className="block text-pd-ink">Your availability (IST)</b>
          {openDays.map((day) => (
            <span key={day} className="block">
              {WEEKDAY_LABELS[day]}: {slots.filter((s) => s.dayOfWeek === day).map(formatSlotRange).join(", ")}
            </span>
          ))}
          {noAvailability && <span className="block">Not set.</span>}
          <Link href="/teacher/calendar" className="font-semibold underline">
            Edit availability
          </Link>
        </div>
      )}

      <Field id="pd-date" label="New start date">
        <input
          id="pd-date"
          type="date"
          min={isLegacy ? undefined : minStartDate}
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className={PD_INPUT}
        />
      </Field>

      {isLegacy && (
        <Field id="pd-sessions" label="New sessions per month">
          <input
            id="pd-sessions"
            type="number"
            min={4}
            max={31}
            value={sessions}
            onChange={(e) => setSessions(e.target.value)}
            className={PD_INPUT}
          />
        </Field>
      )}

      {isCustomPlan ? (
        <Field label={`Class dates (${shownDates.length} selected)`}>
          <CustomDatePicker
            startDateKey={windowStart}
            planType={planType}
            selected={shownDates}
            onToggle={toggleDate}
            isDisabled={isDateUnavailable}
          />
        </Field>
      ) : (
        <Field label="Weekly days">
          <div className="flex flex-wrap gap-2">
            {WEEKDAY_LABELS.map((label, day) => (
              <button
                key={label}
                type="button"
                aria-pressed={days.includes(day)}
                // A selected day stays clickable so it can be removed.
                disabled={!!slots && !openDays.includes(day) && !days.includes(day)}
                className={`${pillFilter(days.includes(day))} disabled:cursor-not-allowed disabled:opacity-40`}
                onClick={() => setDays((c) => toggleWeekday(c, day))}
              >
                {label}
              </button>
            ))}
          </div>
        </Field>
      )}

      <Field id="pd-time" label="Class time" error={scheduleProblem}>
        <select
          id="pd-time"
          value={timeOptions.includes(time) || unchangedGroupSlot ? time : ""}
          disabled={timeOptions.length === 0 && !unchangedGroupSlot}
          aria-invalid={!!scheduleProblem}
          onChange={(e) => setTime(e.target.value)}
          className={PD_INPUT}
        >
          <option value="" disabled>
            Select a time
          </option>
          {timeOptions.map((t) => (
            <option key={t} value={t}>
              {formatTime12(t)}
            </option>
          ))}
          {/* Unchanged group slot outside availability: still show it. */}
          {unchangedGroupSlot && time && !timeOptions.includes(time) && (
            <option value={time}>{formatTime12(time)}</option>
          )}
        </select>
      </Field>

      <Field id="pd-note" label="Note to the parent (required)" error={noteError}>
        <textarea
          id="pd-note"
          maxLength={500}
          value={note}
          aria-invalid={!!noteError}
          onChange={(e) => {
            setNote(e.target.value);
            setNoteError("");
          }}
          className={TD_TEXTAREA}
        />
      </Field>

      {serverError && (
        <p role="alert" className="text-xs font-bold text-pd-red">
          {serverError}
        </p>
      )}
    </PdDialog>
  );
}
