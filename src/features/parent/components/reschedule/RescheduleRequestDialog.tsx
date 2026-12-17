"use client";

import { useMemo, useState } from "react";

import PdDialog from "@/features/parent/components/courses/PdDialog";
import {
  PD_BTN_PRI,
  PD_BTN_SEC,
  PD_ERR,
  PD_INPUT,
  PD_LABEL,
} from "@/features/parent/components/courses/pdUi";
import { monthKeyOf, shiftMonth } from "@/features/parent/components/calendar/calendarLogic";
import { inKid, whenLabel, type LearnerFilter } from "@/features/parent/components/home/homeLogic";
import type { HomeKid } from "@/features/parent/components/home/homeTypes";
import { toIsoDate } from "@/features/parent/components/reschedule/rescheduleLogic";
import { useParentCalendar } from "@/features/parent/hooks/useCalendar";
import { useProposeSessionReschedule } from "@/features/parent/hooks/useProposeSessionReschedule";
import {
  formatClockTime,
  useRescheduleFreeTimes,
} from "@/features/shared/hooks/useRescheduleFreeTimes";
import type { RescheduleRequestRow } from "@/features/shared/types/rescheduleRequest";

const MAX_OPTIONS = 12;
const MIN_REASON = 5;

/** "2026-01-24" -> "24 Jan". */
function formatLastDay(key: string): string {
  const [, m, d] = key.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  return `${d} ${months[m - 1]}`;
}
const TEXTAREA =
  "min-h-24 w-full resize-y rounded-xl border border-pd-line2 bg-white p-3 text-sm text-pd-ink outline-none transition focus:border-pd-brand focus:ring-4 focus:ring-pd-b100 aria-invalid:border-pd-red";

interface Props {
  kids: HomeKid[];
  filter: LearnerFilter;
  /** A class to start on (from "Reschedule" on a class), or null. */
  initialSessionId: string | null;
  onSent: (request: RescheduleRequestRow) => void;
  onClose: () => void;
}

/** "Request a reschedule" dialog: pick a child, a course, an upcoming class, a new date/time and a reason. */
export default function RescheduleRequestDialog({
  kids,
  filter,
  initialSessionId,
  onSent,
  onClose,
}: Props) {
  const now = useMemo(() => new Date(), []);
  const thisMonth = monthKeyOf(now);
  const first = useParentCalendar(thisMonth);
  const second = useParentCalendar(shiftMonth(thisMonth, 1));
  const loading = first.loading || second.loading;

  // Upcoming classes this month and next, for every child.
  const options = useMemo(() => {
    return [...first.occurrences, ...second.occurrences]
      .filter((o) => o.status === "SCHEDULED")
      .map((o) => ({
        o,
        start: o.startsAt ? new Date(o.startsAt) : new Date(`${o.date}T${o.time ?? "00:00"}:00`),
      }))
      .filter((x) => x.start.getTime() > now.getTime())
      .sort((a, b) => a.start.getTime() - b.start.getTime());
  }, [first.occurrences, second.occurrences, now]);

  const [picked, setPicked] = useState<string | null>(initialSessionId);
  const [kidSel, setKidSel] = useState<string | null>(null);
  const [courseSel, setCourseSel] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [reason, setReason] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [errorField, setErrorField] = useState<"" | "reason">("");

  // Child -> course -> class. A class opened from "Reschedule" fills all three.
  const startOption = options.find((x) => x.o.id === picked);
  const kidId =
    kidSel ??
    startOption?.o.studentId ??
    (kids.length === 1 ? kids[0].id : filter !== "all" ? filter : "");

  const kidOptions = options.filter((x) => x.o.studentId === kidId);
  const courses: { id: string; title: string }[] = [];

  kidOptions.forEach(({ o }) => {
    if (!courses.some((c) => c.id === o.courseId)) {
      courses.push({ id: o.courseId, title: o.courseTitle ?? o.subject ?? "Course" });
    }
  });

  const courseId = courseSel ?? startOption?.o.courseId ?? "";
  const classOptions = kidOptions.filter((x) => x.o.courseId === courseId).slice(0, MAX_OPTIONS);
  const chosen = classOptions.find((x) => x.o.id === picked) ?? null;
  const sessionId = chosen?.o.id ?? "";
  const { submit, submitting, error } = useProposeSessionReschedule(sessionId);

  function pickKid(id: string) {
    setKidSel(id);
    setCourseSel(null);
    setPicked(null);
    resetSlot();
  }

  function pickCourse(id: string) {
    setKidSel(kidId);
    setCourseSel(id);
    setPicked(null);
    resetSlot();
  }

  function pickClass(id: string) {
    setKidSel(kidId);
    setCourseSel(courseId);
    setPicked(id || null);
    resetSlot();
  }

  function resetSlot() {
    setDate("");
    setTime("");
    setFieldError("");
    setErrorField("");
  }

  // The class's current slot: a new request must differ from it.
  const originalDate = chosen?.o.date.slice(0, 10) ?? "";
  const originalTime = chosen?.o.time ?? "";
  const isOriginalDay = Boolean(date) && date === originalDate;

  // Patch 5: only the times the teacher is free for the whole class.
  const free = useRescheduleFreeTimes("parent", sessionId, date);
  const freeTimes = isOriginalDay ? free.times.filter((t) => t !== originalTime) : free.times;
  const chosenTime = free.hasWindows && !freeTimes.includes(time) ? "" : time;
  // Patch 6A: day 45 is the last allowed day; later dates are blocked with a message.
  const beyondLimit = Boolean(free.lastDate && date > free.lastDate);
  const sameSlot = Boolean(chosen) && isOriginalDay && Boolean(chosenTime) && chosenTime === originalTime;

  async function handleSend() {
    if (!sessionId) {
      setFieldError("Pick a child, a course and a class first.");
      setErrorField("");
      return;
    }

    setErrorField("");

    if (beyondLimit) {
      setFieldError(free.limitMessage || "That date is past the last allowed day.");
      return;
    }
    if (!date || !chosenTime) {
      setFieldError("Pick a new date and time.");
      return;
    }
    if (sameSlot) {
      setFieldError("That is the class's current date and time. Pick a different date or time.");
      return;
    }
    const reasonLen = reason.trim().length;

    if (reasonLen === 0) {
      setFieldError("Please add a reason.");
      setErrorField("reason");
      return;
    }
    if (reasonLen < MIN_REASON) {
      setFieldError(`Please add a little more detail (at least ${MIN_REASON} characters).`);
      setErrorField("reason");
      return;
    }

    setFieldError("");
    const request = await submit({
      proposedDate: date,
      proposedTime: chosenTime,
      reason: reason.trim(),
    });

    if (request) onSent(request);
  }

  const shownError = fieldError || error;

  return (
    <PdDialog
      title="Request a reschedule"
      onClose={onClose}
      inlineFooter
      footer={
        <>
          <button type="button" onClick={onClose} className={PD_BTN_SEC}>
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSend}
            disabled={submitting || loading || !sessionId || beyondLimit || sameSlot}
            className={PD_BTN_PRI}
          >
            {submitting ? "Sending…" : "Send request"}
          </button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        noValidate
        className="flex flex-col gap-5"
      >
        {kids.length > 1 && (
          <div className="flex flex-col gap-2">
            <label htmlFor="rs-k" className={PD_LABEL}>
              Which child?
            </label>
            <select
              id="rs-k"
              value={kidId}
              disabled={loading}
              onChange={(e) => pickKid(e.target.value)}
              className={PD_INPUT}
            >
              <option value="">Select a child</option>
              {kids.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <label htmlFor="rs-c" className={PD_LABEL}>
            Which course?
          </label>
          <select
            id="rs-c"
            value={courseId}
            disabled={loading || !kidId || courses.length === 0}
            onChange={(e) => pickCourse(e.target.value)}
            className={PD_INPUT}
          >
            <option value="">
              {loading
                ? "Loading courses…"
                : !kidId
                  ? "Select a child first"
                  : courses.length === 0
                    ? "No upcoming classes"
                    : "Select a course"}
            </option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="rs-s" className={PD_LABEL}>
            Which class?
          </label>
          <select
            id="rs-s"
            value={sessionId}
            disabled={loading || !courseId || classOptions.length === 0}
            onChange={(e) => pickClass(e.target.value)}
            className={PD_INPUT}
          >
            <option value="">{courseId ? "Select a class" : "Select a course first"}</option>
            {classOptions.map(({ o, start }) => (
              <option key={o.id} value={o.id}>
                {whenLabel(start, now)}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <label htmlFor="rs-d" className={PD_LABEL}>
              New date
            </label>
            <input
              id="rs-d"
              type="date"
              value={date}
              disabled={!sessionId}
              min={toIsoDate(now)}
              max={free.lastDate ?? undefined}
              aria-invalid={beyondLimit || undefined}
              onChange={(e) => {
                setDate(e.target.value);
                setFieldError("");
              }}
              className={PD_INPUT}
            />
            {free.lastDate && (
              <span className="text-xs text-pd-ink3">
                Last allowed day: {formatLastDay(free.lastDate)} (day 45 of this cycle).
              </span>
            )}
            {beyondLimit && (
              <span role="alert" className={PD_ERR}>
                {free.limitMessage || "That date is past the last allowed day."}
              </span>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="rs-t" className={PD_LABEL}>
              New time
            </label>
            {free.hasWindows ? (
              <select
                id="rs-t"
                value={chosenTime}
                disabled={!date || free.loading || freeTimes.length === 0}
                onChange={(e) => {
                  setTime(e.target.value);
                  setFieldError("");
                }}
                className={PD_INPUT}
              >
                <option value="">
                  {free.loading
                    ? "Loading free times…"
                    : !date
                      ? "Pick a date first"
                      : freeTimes.length === 0
                        ? "No free time on this date"
                        : "Pick a time"}
                </option>
                {freeTimes.map((t) => (
                  <option key={t} value={t}>
                    {formatClockTime(t)}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="rs-t"
                type="time"
                value={time}
                disabled={!sessionId}
                onChange={(e) => {
                  setTime(e.target.value);
                  setFieldError("");
                }}
                className={PD_INPUT}
              />
            )}
            {sameSlot && (
              <span role="alert" className={PD_ERR}>
                That is the class&apos;s current time. Pick a different date or time.
              </span>
            )}
            {free.error && (
              <span role="alert" className={PD_ERR}>
                {free.error}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="rs-r" className={PD_LABEL}>
            Reason
          </label>
          <textarea
            id="rs-r"
            maxLength={300}
            value={reason}
            aria-invalid={errorField === "reason" || undefined}
            onChange={(e) => {
              setReason(e.target.value);
              if (errorField === "reason") {
                setFieldError("");
                setErrorField("");
              }
            }}
            className={TEXTAREA}
          />
          <span className="text-xs text-pd-ink3">
            At least {MIN_REASON} characters · {reason.trim().length}/300
          </span>
          {shownError && (
            <span role="alert" className={PD_ERR}>
              {shownError}
            </span>
          )}
        </div>
      </form>
    </PdDialog>
  );
}
