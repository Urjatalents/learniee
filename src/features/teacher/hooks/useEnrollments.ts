"use client";

import { useEffect, useState } from "react";
import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";
import { isBackgroundRefresh } from "@/lib/refreshBus";

export interface TeacherEnrollment {
  id: string;
  status: string;
  sessionsPerMonth: number;
  noOfMonths: number;
  monthlyRate: string;
  totalAmount: string;
  amountPaid: string;
  cycleStartDate: string;
  dueDate: string;
  scheduleDays: number[];
  scheduleTime: string | null;
  revisedByTeacher: boolean;
  revisionNote: string | null;
  pricingChangedAfterPayment: boolean;
  /** True for enrollments created before the cycle model (old months x sessions pricing, editable schedule). */
  isLegacy: boolean;
  planType?: "MONTHLY" | "WEEKLY";
  sessionLengthMinutes?: number | null;
  /**
   * Newest cycle only. `customDates` (ISO strings) is non-empty on the
   * "Complete month plan" — the parent picked exact dates instead of weekdays.
   */
  cycles?: { customDates: string[] }[];
  sessionsCompletedInCycle: number;
  cyclesCompleted: number;
  cyclePayoutStatus: string;
  student: {
    id: string;
    firstName: string;
    lastName: string;
    visibleName: string | null;
    /** Presigned photo, only for the teacher's own students. */
    photoUrl?: string | null;
  };
  parent: {
    id: string;
    firstName: string;
    lastName: string;
    visibleName: string | null;
    email: string;
    phone: string;
  };
  course: {
    id: string;
    courseTitle: string | null;
    subject: string | null;
    type?: string | null;
    /** Group classes: how a parent may join ("ANYTIME" lets the teacher discuss a change). */
    groupJoinMode?: string | null;
    duration?: string | null;
  };
  chatRoom: { id: string } | null;
  /** Date/time change (Dec 2026): ISO strings; the 48 h clocks run from these. */
  changeDiscussionStartedAt?: string | null;
  changeProposedAt?: string | null;
  changeOldStartDate?: string | null;
  changeOldScheduleDays?: number[] | null;
  changeOldScheduleTime?: string | null;
  changeOldSessionCount?: number | null;
}

export function useTeacherEnrollments() {
  const [enrollments, setEnrollments] = useState<TeacherEnrollment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    load();
  }, []);

  useAutoRefresh(() => load(), { paths: ["/api/teacher/enrollments"] });

  async function load() {
    try {
      if (!isBackgroundRefresh()) setLoading(true);

      const res = await fetch("/api/teacher/enrollments");
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to fetch enrollments");
      }

      setEnrollments(data.enrollments);
    } catch (err) {
      console.error(err);
      setError("Unable to load enrollments.");
    } finally {
      setLoading(false);
    }
  }

  async function act(
    enrollmentId: string,
    body:
      | { action: "APPROVE" }
      | { action: "DISCUSS" }
      | { action: "REJECT"; reason?: string }
      | {
          action: "REVISE";
          note: string;
          cycleStartDate?: string;
          sessionsPerMonth?: number;
          scheduleDays?: number[];
          scheduleTime?: string;
          customDates?: string[];
        },
  ): Promise<boolean> {
    try {
      setError("");
      const res = await fetch(`/api/teacher/enrollments/${enrollmentId}/approval`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to update enrollment");
      }

      setEnrollments((current) =>
        current.map((e) => (e.id === enrollmentId ? { ...e, ...data.enrollment } : e)),
      );

      return true;
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Failed to update enrollment.");

      return false;
    }
  }

  async function setSchedule(
    enrollmentId: string,
    input: { scheduleDays: number[]; scheduleTime: string },
  ) {
    try {
      const res = await fetch(
        `/api/teacher/enrollments/${enrollmentId}/schedule`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        },
      );

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to update schedule");
      }

      setEnrollments((current) =>
        current.map((e) => (e.id === enrollmentId ? { ...e, ...data.enrollment } : e)),
      );
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Failed to update schedule.");
    }
  }

  /**
   * Merges a partial enrollment update into local state — used by
   * `SessionsList`'s per-session "Mark done" (which returns the
   * freshly recomputed enrollment counters from
   * `PATCH /api/teacher/class-sessions/[id]/complete`) so the
   * cycle-progress ring stays in sync without a full refetch.
   */
  function syncEnrollment(enrollmentId: string, patch: Partial<TeacherEnrollment>) {
    setEnrollments((current) =>
      current.map((e) => (e.id === enrollmentId ? { ...e, ...patch } : e)),
    );
  }

  return {
    enrollments,
    loading,
    error,
    reload: load,
    approve: (id: string) => act(id, { action: "APPROVE" }),
    discuss: (id: string) => act(id, { action: "DISCUSS" }),
    reject: (id: string, reason?: string) => act(id, { action: "REJECT", reason }),
    revise: (
      id: string,
      input: {
        note: string;
        cycleStartDate?: string;
        sessionsPerMonth?: number;
        scheduleDays?: number[];
        scheduleTime?: string;
        customDates?: string[];
      },
    ) => act(id, { action: "REVISE", ...input }),
    setSchedule,
    syncEnrollment,
  };
}
