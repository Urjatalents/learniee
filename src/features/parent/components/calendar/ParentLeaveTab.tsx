"use client";

import { useState, type FormEvent } from "react";
import { CalendarOff } from "lucide-react";

import { PD_BTN_PRI, PD_INPUT, PdEmpty } from "@/features/parent/components/courses/pdUi";
import { usePdToast } from "@/features/parent/components/courses/usePdToast";
import { useParentLeaves } from "@/features/parent/hooks/useParentLeaves";
import { useStudents } from "@/features/parent/hooks/useStudents";
import { SESSION_POLICY } from "@/lib/platformConfig";
import { addDays, parseDateKey, toDateKey, todayInPlatformTz } from "@/lib/platformTime";

const LABEL = "flex flex-col gap-1.5 text-[13px] font-medium text-pd-ink2";

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** Parent Calendar → Leave: save time off for a child (classes move at once). */
export default function ParentLeaveTab() {
  const { students } = useStudents();
  const { leaves, loading, error, submitting, submit } = useParentLeaves();
  const { toast, toastNode } = usePdToast();

  const today = toDateKey(todayInPlatformTz());
  const [studentId, setStudentId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");
  const [formError, setFormError] = useState("");

  const chosenStudent = studentId || (students.length === 1 ? students[0].id : "");

  // Leave is capped at `maxLeaveDays`, counting both end days.
  const startParsed = parseDateKey(startDate);
  const lastAllowed = startParsed
    ? toDateKey(addDays(startParsed, SESSION_POLICY.maxLeaveDays - 1))
    : undefined;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError("");

    if (!chosenStudent || !startDate || !endDate || endDate < startDate || reason.trim().length < 3) {
      setFormError("Pick a child, valid dates and add a reason.");
      return;
    }

    if (lastAllowed && endDate > lastAllowed) {
      setFormError(`Leave can be at most ${SESSION_POLICY.maxLeaveDays} days at a time.`);
      return;
    }

    const result = await submit({
      studentId: chosenStudent,
      startDate,
      endDate,
      reason: reason.trim(),
    });

    if (result) {
      setStartDate("");
      setEndDate("");
      setReason("");
      toast(
        result.held > 0
          ? "Leave saved. Pick new dates in My Classes."
          : result.moved > 0
            ? "Leave saved and classes moved"
            : "Leave saved",
      );
    }
  }

  return (
    <div className="mt-5 flex flex-col gap-6 min-[1180px]:grid min-[1180px]:grid-cols-[minmax(0,1fr)_340px] min-[1180px]:items-start">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex min-w-0 flex-col gap-5 rounded-2xl border border-pd-line bg-white p-4"
      >
        <h2 className="text-[17px] font-semibold text-pd-ink">Request leave</h2>
        <p className="text-[13px] text-pd-ink3">
          Leave can be up to {SESSION_POLICY.maxLeaveDays} days and applies straight away. Weekly
          classes move to the end of the plan; for hand-picked dates you choose the new date. If a
          class can’t fit inside its {SESSION_POLICY.completionWindowDays}-day window, the leave isn’t
          saved. Group classes and classes under {SESSION_POLICY.cancelNoticeHours} hours away don’t
          move. A saved leave can’t be withdrawn.
        </p>

        <label className={LABEL}>
          Child
          <select
            value={chosenStudent}
            onChange={(e) => setStudentId(e.target.value)}
            className={PD_INPUT}
          >
            <option value="">Select a child</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.visibleName || `${s.firstName} ${s.lastName}`}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className={LABEL}>
            From
            <input
              type="date"
              min={today}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className={PD_INPUT}
            />
          </label>
          <label className={LABEL}>
            To
            <input
              type="date"
              min={startDate || today}
              max={lastAllowed}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className={PD_INPUT}
            />
          </label>
        </div>

        <label className={LABEL}>
          Reason
          <textarea
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="min-h-24 w-full resize-y rounded-xl border border-pd-line2 bg-white p-3 text-sm text-pd-ink outline-none transition focus:border-pd-brand focus:ring-4 focus:ring-pd-b100"
          />
        </label>

        {(formError || error) && (
          <p role="alert" className="text-[13px] text-pd-red">
            {formError || error}
          </p>
        )}

        <button type="submit" disabled={submitting} className={`${PD_BTN_PRI} self-start`}>
          {submitting ? "Saving…" : "Save leave"}
        </button>
      </form>

      <section aria-labelledby="leave-list" className="min-w-0">
        <h2 id="leave-list" className="mb-3 font-heading text-[19px] font-semibold text-pd-ink">
          Saved leave
        </h2>

        {loading && leaves.length === 0 ? (
          <p className="text-[13px] text-pd-ink3">Loading…</p>
        ) : leaves.length === 0 ? (
          <div className="rounded-2xl border border-pd-line bg-white">
            <PdEmpty icon={CalendarOff} title="No leave yet" text="Leave you save will show up here." />
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-pd-line bg-white">
            {leaves.map((leave) => (
              <div key={leave.id} className="border-t border-pd-line px-4 py-3.5 first:border-t-0">
                <b className="block text-sm font-medium text-pd-ink">
                  {formatDate(leave.startDate)}
                  {leave.endDate.slice(0, 10) !== leave.startDate.slice(0, 10)
                    ? ` – ${formatDate(leave.endDate)}`
                    : ""}
                </b>
                <small className="block text-[13px] text-pd-ink3">
                  {leave.student.visibleName || leave.student.firstName} · {leave.reason}
                </small>
              </div>
            ))}
          </div>
        )}
      </section>

      {toastNode}
    </div>
  );
}
