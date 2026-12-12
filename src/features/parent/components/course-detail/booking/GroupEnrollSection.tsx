"use client";

import { Users } from "lucide-react";

import {
  ageFitsGroup,
  GROUP_MIN_CLASSES_LEFT,
  groupClassesLeft,
  groupFirstClassKey,
  groupRegistrationState,
  resolveGroupStartDate,
  type GroupBookingInfo,
} from "@/features/courses/utils/groupClass";
import { formatTime12 } from "@/features/shared/utils/availability";
import { formatCycleSummary } from "@/features/shared/utils/cyclePlan";
import { WEEKDAY_LABELS } from "@/features/shared/utils/weekdays";
import { todayInPlatformTz } from "@/lib/platformTime";
import PayActions from "./PayActions";
import WaitlistPanel from "./WaitlistPanel";
import { useGroupWaitlist } from "./useGroupWaitlist";
import type { useEnrollment } from "./useEnrollment";

interface Props {
  enroll: ReturnType<typeof useEnrollment>;
  group: GroupBookingInfo;
  studentsLoading: boolean;
  studentCount: number;
  /** Age of the selected child (null = none picked / unknown). */
  studentAge: number | null;
  courseId: string;
  /** The selected child ("" = none). */
  studentId: string;
}

const formatDay = (key: string | null) =>
  key
    ? new Date(`${key}T00:00:00Z`).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : "?";

/**
 * Enroll step for a group class. Same payment flow as an individual
 * enrollment (card, Wallet part-payment, Wallet-only) — but the teacher
 * has already fixed the days, time and price, so the parent only chooses
 * the child (above) and, for an open group, a start date.
 */
export default function GroupEnrollSection({
  enroll,
  group,
  studentsLoading,
  studentCount,
  studentAge,
  courseId,
  studentId,
}: Props) {
  const {
    startDate,
    setStartDate,
    minStartDate,
    startInPast,
    cyclePlan,
    planProblem,
    pricePreview,
    enrolling,
  } = enroll;

  const timeBound = group.mode === "TIME_BOUND";
  const monthlyFixed = group.joinMode === "MONTHLY_FIXED";
  const anytime = group.joinMode === "ANYTIME";
  const waitlist = useGroupWaitlist(courseId, group.waitlistMax > 0);
  const freeSeats =
    waitlist.info?.freeSeats ??
    (group.maxStudents === null ? null : Math.max(group.maxStudents - group.seatsTaken, 0));
  const waiting = waitlist.info?.waiting ?? group.waiting;
  const mine = waitlist.info?.mine.find((m) => m.studentId === studentId) ?? null;
  const seatHeld = !!mine && freeSeats !== null && mine.position <= freeSeats;
  // Seats this child can actually take: free ones minus those owed to the waitlist.
  const seatsLeft = freeSeats === null ? null : seatHeld ? freeSeats : mine ? 0 : Math.max(freeSeats - waiting, 0);
  // Keep the pay step (and its success message) once this enrollment went through.
  const full = seatsLeft === 0 && !enroll.enrollSuccess;
  // Registration closes on the teacher's end date, or earlier (the day before the
  // last 4 classes) for a one-time group that allows mid-way joining.
  const registration = groupRegistrationState(group.regStartDate, group.lastRegistrationDate);
  const registrationOpen = registration === "OPEN";
  // Only flag a mismatch once a child is picked.
  const ageMismatch =
    studentAge !== null && !ageFitsGroup(studentAge, group.ageMin, group.ageMax);
  // Groups from before the joining option existed close once started; the
  // newer ones close only when their last batch is over.
  const joinCheck = resolveGroupStartDate({
    mode: group.mode,
    joinMode: group.joinMode,
    groupStartDate: group.startDate,
    groupEndDate: group.endDate,
    requested: startDate,
    today: todayInPlatformTz(),
    days: group.days,
    registrationEnd: group.regEndDate,
  });
  // Classes start after registration closes.
  const firstClassKey = groupFirstClassKey({
    mode: group.mode,
    joinMode: group.joinMode,
    registrationEnd: group.regEndDate,
  });
  const joinFailed = !!group.joinMode && !joinCheck.ok;
  // Mid-way joining: fewer than 4 classes left from the chosen start date.
  const tooFewLeft = joinFailed && !joinCheck.ok && joinCheck.reason === "TOO_FEW_LEFT";
  const ended = joinFailed && !tooFewLeft;
  const closed = (timeBound && !group.joinMode && startInPast) || joinFailed;
  const midwayJoin = timeBound && !!group.joinMode;
  const joiningMidway = midwayJoin && !!group.startDate && !!startDate && startDate > group.startDate;
  const classesLeft = joiningMidway ? groupClassesLeft(group.days, startDate, group.endDate) : null;
  const closesEarly =
    midwayJoin &&
    !!group.lastRegistrationDate &&
    group.lastRegistrationDate !== group.regEndDate &&
    group.lastRegistrationDate >= (group.regStartDate ?? "");
  // Earliest date the date picker allows (a time-bound group can't be joined before it starts).
  const basePickerMin = timeBound && group.startDate && group.startDate > minStartDate ? group.startDate : minStartDate;
  const pickerMin = firstClassKey && firstClassKey > basePickerMin ? firstClassKey : basePickerMin;
  // Latest start that still leaves 4 classes (mid-way joining), else the group's end.
  const pickerMax = timeBound && group.endDate ? (group.lastStartDate ?? group.endDate) : undefined;
  // The parent picks the date for an open group, and for any "anytime" group.
  const showDatePicker = anytime || (!timeBound && !group.joinMode);

  const cannotPay =
    enrolling ||
    studentsLoading ||
    studentCount === 0 ||
    full ||
    !registrationOpen ||
    ageMismatch ||
    closed ||
    !startDate ||
    startInPast ||
    !cyclePlan ||
    !!planProblem;

  const total = pricePreview?.totalAmount ?? group.pricePerSession;

  return (
    <div>
      <div className="rounded-xl bg-violet-50 px-3 py-2.5 mb-3 text-xs text-gray-600 space-y-1">
        <p className="font-bold text-gray-800 flex items-center gap-1.5">
          <Users size={13} /> Group class
          {seatsLeft !== null && (
            <span className="font-semibold text-gray-600">
              · {full ? "Full" : `${seatsLeft} seat${seatsLeft === 1 ? "" : "s"} left`}
            </span>
          )}
        </p>
        {group.ageMin != null && group.ageMax != null && <p>For ages {group.ageMin}–{group.ageMax}</p>}
        {group.regStartDate && (
          <p>
            Registration: {formatDay(group.regStartDate)}
            {group.regEndDate ? ` – ${formatDay(group.regEndDate)}` : " onwards"}
          </p>
        )}
        {closesEarly && (
          <p>
            Registration closes automatically on {formatDay(group.lastRegistrationDate)}, before the last{" "}
            {GROUP_MIN_CLASSES_LEFT} classes.
          </p>
        )}
        <p>
          {group.days.map((d) => WEEKDAY_LABELS[d]).join(", ")} at {formatTime12(group.time)} (IST)
        </p>
        <p>
          {timeBound
            ? `Fixed batch: ${formatDay(group.startDate)} – ${formatDay(group.endDate)}`
            : "Open group"}
        </p>
        {firstClassKey && <p>Classes begin after registration closes (from {formatDay(firstClassKey)}).</p>}
        {monthlyFixed && <p>Monthly fixed — you join at the start of a monthly batch.</p>}
        {anytime && !midwayJoin && <p>Anytime — join on any date you choose.</p>}
        {midwayJoin && (
          <p>
            Mid-way joining allowed — you pay only for the classes still left. Nobody can join when fewer than{" "}
            {GROUP_MIN_CLASSES_LEFT} are left.
          </p>
        )}
        {!group.joinMode && !timeBound && <p>Join any time.</p>}
        <p>
          <span className="font-bold text-gray-800">₹{group.pricePerSession.toLocaleString("en-IN")}</span> per
          session, charged for the sessions in your cycle
        </p>
      </div>

      {full && group.waitlistMax === 0 && (
        <p className="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2 mb-3">
          Full — this group has no seats left right now. Please check back later.
        </p>
      )}

      {seatHeld && mine?.expiresAt && (
        <p className="text-xs text-emerald-800 bg-emerald-50 rounded-xl px-3 py-2 mb-3">
          A seat is held for your child until{" "}
          {new Date(mine.expiresAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}.
          Enroll before then.
        </p>
      )}

      {registration === "NOT_OPEN" && (
        <p className="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2 mb-3">
          Registration opens on {formatDay(group.regStartDate)}.
        </p>
      )}

      {registration === "CLOSED" && (
        <p className="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2 mb-3">
          Registration for this group has closed.
        </p>
      )}

      {ageMismatch && (
        <p className="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2 mb-3">
          This group is for ages {group.ageMin}–{group.ageMax}. Pick a child in that age range.
        </p>
      )}

      {closed && (
        <p className="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2 mb-3">
          {tooFewLeft
            ? `Fewer than ${GROUP_MIN_CLASSES_LEFT} classes are left from that date, so new students can't join. Pick an earlier start date.`
            : ended
              ? "This group has ended, so new students can't join."
              : "This group has already started, so new students can't join."}
        </p>
      )}

      {monthlyFixed && !closed && (
        <p className="text-xs text-gray-600 bg-violet-50 rounded-xl px-3 py-2.5 mb-3">
          Your child joins the next batch, starting{" "}
          <span className="font-bold text-gray-800">{formatDay(startDate)}</span>. Classes begin on that date.
        </p>
      )}

      {joiningMidway && !closed && classesLeft !== null && (
        <p className="text-xs text-gray-600 bg-violet-50 rounded-xl px-3 py-2.5 mb-3">
          This group has already started. {classesLeft} class{classesLeft === 1 ? "" : "es"} left from{" "}
          <span className="font-bold text-gray-800">{formatDay(startDate)}</span> — you pay only for the classes
          from your start date, not the ones already held.
        </p>
      )}

      {showDatePicker && (
        <div className="mb-3">
          <label className="block text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">
            Start date
          </label>
          <input
            type="date"
            min={pickerMin}
            max={pickerMax}
            value={startDate}
            onChange={(e) => setStartDate(e.target.value && e.target.value < pickerMin ? pickerMin : e.target.value)}
            className="w-full text-sm border border-violet-100 rounded-xl px-3 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-brand/30"
          />
          {startInPast && <p className="text-xs text-red-600 mt-1">The start date can&apos;t be in the past.</p>}
        </div>
      )}

      {cyclePlan && !startInPast && (
        <div className="text-xs text-gray-600 bg-violet-50 rounded-xl px-3 py-2.5 mb-3 space-y-0.5">
          <p className="font-bold text-gray-800">{formatCycleSummary(cyclePlan)}</p>
          {planProblem && <p className="text-red-600">{planProblem}</p>}
        </div>
      )}

      {full && group.waitlistMax > 0 ? (
        <WaitlistPanel
          waitlist={waitlist}
          studentId={studentId}
          position={mine?.position ?? null}
          waiting={waiting}
          max={group.waitlistMax}
          canJoin={registrationOpen && !ageMismatch}
        />
      ) : (
        <PayActions enroll={enroll} total={total} action="Join group" disabled={cannotPay} />
      )}
    </div>
  );
}
