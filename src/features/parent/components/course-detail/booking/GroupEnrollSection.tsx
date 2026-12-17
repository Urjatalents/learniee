"use client";

import { useState } from "react";
import { Loader2, Users } from "lucide-react";

import { Modal } from "@/components/ui/modal";

import {
  ageFitsGroup,
  GROUP_MIN_CLASSES_LEFT,
  GROUP_WAITLIST_OFFER_HOURS,
  groupClassesLeft,
  groupFirstClassKey,
  groupRegistrationState,
  groupSeatState,
  resolveGroupStartDate,
  type GroupBookingInfo,
} from "@/features/courses/utils/groupClass";
import { formatTime12 } from "@/features/shared/utils/availability";
import { formatCycleSummary } from "@/features/shared/utils/cyclePlan";
import { WEEKDAY_LABELS } from "@/features/shared/utils/weekdays";
import { todayInPlatformTz } from "@/lib/platformTime";
import { useGroupWaitlist } from "@/features/parent/hooks/useGroupWaitlist";
import PayActions from "./PayActions";
import type { useEnrollment } from "./useEnrollment";

interface Props {
  enroll: ReturnType<typeof useEnrollment>;
  group: GroupBookingInfo;
  courseId: string;
  /** The child picked above ("" = none). */
  studentId: string;
  studentsLoading: boolean;
  studentCount: number;
  /** Age of the selected child (null = none picked / unknown). */
  studentAge: number | null;
}

const formatDeadline = (iso: string) =>
  `${new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  })} IST`;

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
  courseId,
  studentId,
  studentsLoading,
  studentCount,
  studentAge,
}: Props) {
  const waitlist = useGroupWaitlist(courseId);
  // Which waitlist action is waiting for the parent's "yes" in the confirm pop-up.
  const [confirmLeave, setConfirmLeave] = useState(false);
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
  // Live numbers once loaded (the page copy can be minutes old); the page copy until then.
  const seatsTaken = waitlist.loaded ? waitlist.seatsTaken : group.seatsTaken;
  const queued = waitlist.loaded ? waitlist.count : group.waitlistCount;
  const offeredSeats = waitlist.loaded ? waitlist.offered : group.offeredSeats;
  const waitlistLimit = waitlist.loaded ? waitlist.limit : group.waitlistLimit;
  const myEntry = waitlist.mine.find((e) => e.studentId === studentId) ?? null;
  // A seat held for THIS child is not "taken" from their point of view.
  const myOffer = myEntry?.status === "OFFERED" ? myEntry : null;
  const heldForOthers = Math.max(offeredSeats - (myOffer ? 1 : 0), 0);
  const seatState = groupSeatState({
    maxStudents: group.maxStudents,
    seatsTaken,
    offeredSeats: heldForOthers,
    waitlistLimit,
    waitlistCount: queued,
  });
  const seatsLeft = group.maxStudents === null ? null : Math.max(group.maxStudents - seatsTaken - heldForOthers, 0);
  const full = seatState !== "OPEN_SEATS";
  // Registration closes on the teacher's end date, or earlier (the day before the
  // last 4 classes) for a one-time group that allows mid-way joining.
  const registration = groupRegistrationState(group.regStartDate, group.lastRegistrationDate);
  // After the registration period the waitlist is closed; it (and sign-ups) come back
  // only when the teacher continues the group.
  const reopened = waitlist.loaded && waitlist.reopened;
  const registrationOpen = registration === "OPEN" || reopened;
  const waitlistOpen = waitlist.loaded ? waitlist.open : registration === "OPEN";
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
    (full && !myOffer) ||
    !registrationOpen ||
    ageMismatch ||
    closed ||
    !startDate ||
    startInPast ||
    !cyclePlan ||
    !!planProblem;

  const total = pricePreview?.totalAmount ?? group.pricePerSession;
  const canJoinWaitlist = seatState === "WAITLIST" && waitlistOpen && !ageMismatch && !myEntry;

  return (
    <div>
      <div className="mb-3 rounded-xl bg-violet-50 px-3.5 py-3 text-xs text-gray-600">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-bold text-gray-800">
            <Users size={14} /> Group class
          </p>
          {seatsLeft !== null && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                seatState === "OPEN_SEATS" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
              }`}
            >
              {seatState === "FULL"
                ? "Full"
                : seatState === "WAITLIST"
                  ? waitlistOpen
                    ? "Full · waitlist open"
                    : "Full · waitlist closed"
                  : `${seatsLeft} seat${seatsLeft === 1 ? "" : "s"} left`}
            </span>
          )}
        </div>

        <dl className="m-0 grid grid-cols-[88px_1fr] gap-x-3 gap-y-2 [&_dd]:m-0 [&_dt]:m-0">
          {group.ageMin != null && group.ageMax != null && (
            <>
              <dt className="font-semibold text-gray-500">Ages</dt>
              <dd className="font-semibold text-gray-800">
                {group.ageMin}–{group.ageMax} years
              </dd>
            </>
          )}

          {group.regStartDate && (
            <>
              <dt className="font-semibold text-gray-500">Registration</dt>
              <dd className="font-semibold text-gray-800">
                {formatDay(group.regStartDate)}
                {group.regEndDate ? ` – ${formatDay(group.regEndDate)}` : " onwards"}
                {closesEarly && (
                  <span className="mt-0.5 block font-normal text-gray-600">
                    Closes automatically on {formatDay(group.lastRegistrationDate)}, before the last{" "}
                    {GROUP_MIN_CLASSES_LEFT} classes.
                  </span>
                )}
              </dd>
            </>
          )}

          <dt className="font-semibold text-gray-500">Class days</dt>
          <dd className="font-semibold text-gray-800">
            {group.days.map((d) => WEEKDAY_LABELS[d]).join(", ")} at {formatTime12(group.time)} (IST)
          </dd>

          <dt className="font-semibold text-gray-500">Batch</dt>
          <dd className="font-semibold text-gray-800">
            {timeBound ? `${formatDay(group.startDate)} – ${formatDay(group.endDate)}` : "Ongoing (no end date)"}
            <span className="mt-0.5 block font-normal text-gray-600">
              {timeBound ? "Fixed batch" : "Open group"}
            </span>
          </dd>

          {firstClassKey && (
            <>
              <dt className="font-semibold text-gray-500">First class</dt>
              <dd className="font-semibold text-gray-800">
                From {formatDay(firstClassKey)}
                <span className="mt-0.5 block font-normal text-gray-600">Classes begin after registration closes.</span>
              </dd>
            </>
          )}

          <dt className="font-semibold text-gray-500">Joining</dt>
          <dd className="text-gray-800">
            {monthlyFixed && "You join at the start of a monthly batch."}
            {anytime && !midwayJoin && "You can join on any date you choose."}
            {midwayJoin &&
              `You can join mid-way and pay only for the classes still left. Nobody can join when fewer than ${GROUP_MIN_CLASSES_LEFT} are left.`}
            {!group.joinMode && !timeBound && "You can join any time."}
            {!group.joinMode && timeBound && "Your child starts with the group."}
          </dd>

          <dt className="font-semibold text-gray-500">Price</dt>
          <dd className="text-gray-800">
            <span className="font-bold">₹{group.pricePerSession.toLocaleString("en-IN")}</span> per session
            <span className="mt-0.5 block text-gray-600">You pay for the sessions in your cycle.</span>
          </dd>
        </dl>
      </div>

      {myOffer?.offerExpiresAt && (
        <p className="text-xs text-emerald-800 bg-emerald-50 rounded-xl px-3 py-2 mb-3">
          A seat opened and is held for this child until{" "}
          <span className="font-bold">{formatDeadline(myOffer.offerExpiresAt)}</span>. Enroll before then — after that
          it goes to the next parent in line.
        </p>
      )}

      {seatState === "FULL" && !myOffer && (
        <p className="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2 mb-3">
          Full — this group has no seats left and its waitlist is full. Please check back later.
        </p>
      )}

      {seatState === "WAITLIST" && !waitlistOpen && !myOffer && !myEntry && (
        <p className="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2 mb-3">
          This group is full and its waitlist is closed because registration has ended. It opens again only if the
          teacher continues the group.
        </p>
      )}

      {seatState === "WAITLIST" && waitlistOpen && !myOffer && !myEntry && (
        <p className="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2 mb-3">
          This group is full. Join the waitlist ({queued} of {waitlistLimit} places taken): if a seat opens, the first
          parent in line is told and gets {GROUP_WAITLIST_OFFER_HOURS} hours to enroll.
        </p>
      )}

      {myEntry?.status === "WAITING" && (
        <p className="text-xs text-violet-800 bg-violet-50 rounded-xl px-3 py-2 mb-3">
          This child is on the waitlist — <span className="font-bold">#{myEntry.position}</span> in line. We will
          notify you if a seat opens.
        </p>
      )}

      {waitlist.error && <p className="text-xs text-red-600 mb-3">{waitlist.error}</p>}

      {registration === "NOT_OPEN" && (
        <p className="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2 mb-3">
          Registration opens on {formatDay(group.regStartDate)}.
        </p>
      )}

      {registration === "CLOSED" && !reopened && (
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

      {canJoinWaitlist ? (
        <button
          type="button"
          disabled={!studentId || waitlist.busy}
          onClick={() => waitlist.join(studentId)}
          className="w-full rounded-xl bg-brand text-white text-sm font-bold py-3 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        >
          {waitlist.busy && <Loader2 size={14} className="animate-spin" />}
          {studentId ? "Join waitlist" : "Pick a child to join the waitlist"}
        </button>
      ) : myEntry?.status === "WAITING" ? (
        <button
          type="button"
          disabled={waitlist.busy}
          onClick={() => setConfirmLeave(true)}
          className="w-full rounded-xl border border-violet-200 text-brand-dark text-sm font-bold py-3 disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {waitlist.busy && <Loader2 size={14} className="animate-spin" />}
          Leave waitlist
        </button>
      ) : (
        <>
          <PayActions
            enroll={enroll}
            total={total}
            action="Join group"
            disabled={cannotPay}
          />

          {/* A seat was allotted from the waitlist: the parent can give it up so the next parent in line gets it. */}
          {myOffer && (
            <button
              type="button"
              disabled={waitlist.busy || enrolling}
              onClick={() => setConfirmLeave(true)}
              className="mt-2 w-full rounded-full border border-red-100 py-2.5 text-xs font-bold text-red-600 hover:bg-red-50 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {waitlist.busy && <Loader2 size={13} className="animate-spin" />}
              Cancel this seat
            </button>
          )}
        </>
      )}

      {confirmLeave && (
        <Modal
          onClose={() => setConfirmLeave(false)}
          label={myOffer ? "Cancel the allotted seat" : "Leave the waitlist"}
          panelClassName="max-w-sm rounded-3xl bg-white p-6 text-center shadow-xl"
        >
          <p className="font-heading text-base font-bold text-gray-800">
            {myOffer ? "Cancel this seat?" : "Leave the waitlist?"}
          </p>
          <p className="mt-2 text-sm text-gray-600">
            {myOffer
              ? "The seat held for your child will go to the next parent in line right away. You can't undo this — to get a seat again you would have to join the waitlist again, if there is room."
              : "Your child will lose their place in line (#" +
                (myEntry?.position ?? "?") +
                "). To get a place again you would have to join the waitlist again, at the back of the line."}
          </p>

          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              disabled={waitlist.busy}
              onClick={async () => {
                await waitlist.leave(studentId);
                setConfirmLeave(false);
              }}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-red-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
            >
              {waitlist.busy && <Loader2 size={14} className="animate-spin" />}
              {myOffer ? "Yes, cancel the seat" : "Yes, leave the waitlist"}
            </button>
            <button
              type="button"
              disabled={waitlist.busy}
              onClick={() => setConfirmLeave(false)}
              className="w-full rounded-full bg-violet-50 px-4 py-2.5 text-sm font-bold text-brand-dark hover:bg-violet-100"
            >
              {myOffer ? "Keep my seat" : "Stay on the waitlist"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
