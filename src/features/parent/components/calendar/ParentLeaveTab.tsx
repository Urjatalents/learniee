"use client";

import { useState, type FormEvent } from "react";
import { CalendarOff } from "lucide-react";

import { PD_BTN_PRI, PD_INPUT, PdEmpty } from "@/features/parent/components/courses/pdUi";
import { usePdToast } from "@/features/parent/components/courses/usePdToast";
import { useParentLeaves, type ParentLeaveItem } from "@/features/parent/hooks/useParentLeaves";
import { useStudents } from "@/features/parent/hooks/useStudents";
import { SESSION_POLICY } from "@/lib/platformConfig";
import { addDays, parseDateKey, toDateKey, todayInPlatformTz } from "@/lib/platformTime";

const LABEL = "flex flex-col gap-1.5 text-[13px] font-medium text-pd-ink2";

const STATUS: Record<ParentLeaveItem["status"], { label: string; className: string }> = {
  PENDING: { label: "Awaiting admin", className: "bg-amber-100 text-amber-700" },
  APPROVED: { label: "Approved", className: "bg-green-100 text-green-700" },
  REJECTED: { label: "Rejected", className: "bg-red-100 text-red-700" },
  CANCELLED: { label: "Withdrawn", className: "bg-gray-200 text-gray-600" },
};

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** Parent Calendar → Leave: ask Admin for time off for a child (classes move once approved). */
export default function ParentLeaveTab() {
  const { students } = useStudents();
  const { leaves, loading, error, submitting, busyId, submit, cancel } = useParentLeaves();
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

    const sent = await submit({
      studentId: chosenStudent,
      startDate,
      endDate,
      reason: reason.trim(),
    });

    if (sent) {
      setStartDate("");
      setEndDate("");
      setReason("");
      toast("Leave request sent to Admin");
    }
  }

  async function handleWithdraw(leaveId: string) {
    if (await cancel(leaveId)) toast("Leave request withdrawn");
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
          Leave can be up to {SESSION_POLICY.maxLeaveDays} days and needs Admin approval. Once it is
          approved, weekly classes move to the end of the plan; for hand-picked dates you choose the new
          date. If a class can’t fit inside its {SESSION_POLICY.completionWindowDays}-day window, the
          request can’t be sent. Group classes and classes under {SESSION_POLICY.cancelNoticeHours} hours
          away don’t move. You can withdraw a request until Admin responds.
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
          {submitting ? "Sending…" : "Send for approval"}
        </button>
      </form>

      <section aria-labelledby="leave-list" className="min-w-0">
        <h2 id="leave-list" className="mb-3 font-heading text-[19px] font-semibold text-pd-ink">
          Leave requests
        </h2>

        {loading && leaves.length === 0 ? (
          <p className="text-[13px] text-pd-ink3">Loading…</p>
        ) : leaves.length === 0 ? (
          <div className="rounded-2xl border border-pd-line bg-white">
            <PdEmpty icon={CalendarOff} title="No leave requests yet" text="Leave you request will show up here." />
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-pd-line bg-white">
            {leaves.map((leave) => {
              const status = STATUS[leave.status] ?? STATUS.CANCELLED;

              return (
                <div key={leave.id} className="border-t border-pd-line px-4 py-3.5 first:border-t-0">
                  <div className="flex items-start justify-between gap-3">
                    <b className="block text-sm font-medium text-pd-ink">
                      {formatDate(leave.startDate)}
                      {leave.endDate.slice(0, 10) !== leave.startDate.slice(0, 10)
                        ? ` – ${formatDate(leave.endDate)}`
                        : ""}
                    </b>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-medium ${status.className}`}
                    >
                      {status.label}
                    </span>
                  </div>
                  <small className="block text-[13px] text-pd-ink3">
                    {leave.student.visibleName || leave.student.firstName} · {leave.reason}
                  </small>
                  {leave.status === "REJECTED" && leave.adminNote && (
                    <small className="mt-1 block text-[13px] text-pd-ink3">
                      Note from Admin: {leave.adminNote}
                    </small>
                  )}
                  {leave.status === "PENDING" && (
                    <button
                      type="button"
                      disabled={busyId === leave.id}
                      onClick={() => void handleWithdraw(leave.id)}
                      className="mt-2 text-[13px] font-medium text-pd-red underline-offset-2 hover:underline disabled:opacity-50"
                    >
                      {busyId === leave.id ? "Withdrawing…" : "Withdraw request"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {toastNode}
    </div>
  );
}
