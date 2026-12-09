import { ENROLLMENT_CHANGE_POLICY } from "@/lib/platformConfig";

/** Fields of an enrollment row the date/time change screens read. */
export interface DateTimeChangeFields {
  status: string;
  cycleStartDate: string;
  scheduleDays: number[];
  scheduleTime: string | null;
  sessionsPerMonth: number;
  changeDiscussionStartedAt?: string | null;
  changeProposedAt?: string | null;
  changeOldStartDate?: string | null;
  changeOldScheduleDays?: number[] | null;
  changeOldScheduleTime?: string | null;
  changeOldSessionCount?: number | null;
}

const HOUR_MS = 60 * 60 * 1000;

/** When the Teacher's 48 h to submit a new date/time run out (null if no discussion is open). */
export function teacherChangeDeadline(e: Pick<DateTimeChangeFields, "changeDiscussionStartedAt">) {
  return e.changeDiscussionStartedAt
    ? new Date(new Date(e.changeDiscussionStartedAt).getTime() + ENROLLMENT_CHANGE_POLICY.teacherHours * HOUR_MS)
    : null;
}

/** When the Parent's 48 h to Accept or Decline run out (null if nothing is proposed). */
export function parentChangeDeadline(e: Pick<DateTimeChangeFields, "changeProposedAt">) {
  return e.changeProposedAt
    ? new Date(new Date(e.changeProposedAt).getTime() + ENROLLMENT_CHANGE_POLICY.parentHours * HOUR_MS)
    : null;
}

/** True while the Teacher has "Discuss a change" open and still owes the new date/time. */
export function isDiscussionOpen(e: Pick<DateTimeChangeFields, "status" | "changeDiscussionStartedAt">) {
  return (
    !!e.changeDiscussionStartedAt &&
    (e.status === "PENDING_TEACHER_APPROVAL" || e.status === "PENDING_ADMIN_APPROVAL")
  );
}

/** True when the Teacher has proposed and the Parent has not answered yet. */
export function isProposalWithParent(e: Pick<DateTimeChangeFields, "status">) {
  return e.status === "PENDING_PARENT_RECONFIRMATION";
}

/** True once a proposal was accepted and the enrollment sits with Admin. */
export function hasDateTimeChanged(e: Pick<DateTimeChangeFields, "status" | "changeProposedAt">) {
  return !!e.changeProposedAt && e.status === "PENDING_ADMIN_APPROVAL";
}

/** "12 Dec, 4:30 pm" */
export function formatDeadline(date: Date) {
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** "5 Jan 2027" from an ISO date string. */
export function formatChangeDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
