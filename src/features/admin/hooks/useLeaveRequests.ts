"use client";

import { useEffect, useState } from "react";
import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";
import { isBackgroundRefresh } from "@/lib/refreshBus";

export interface AdminLeaveClass {
  sessionId: string;
  subject: string;
  studentName: string;
  /** Where the class was (for ALREADY_MOVED, its time before the reschedule). */
  originalDate: string;
  originalStartsAt: string | null;
  /** MOVES: would get a new slot. PICK_DATE: waits for the parent's new date (hand-picked
   *  dates). NO_SLOT: would be excused. TOO_SOON: can't be moved.
   *  ALREADY_MOVED: was rescheduled out of these dates earlier. */
  outcome: "MOVES" | "PICK_DATE" | "NO_SLOT" | "TOO_SOON" | "ALREADY_MOVED";
  newStartsAt: string | null;
  /** Whether the new date is inside the cycle's 45 days. Null when there is no new date. */
  fitsInWindow: boolean | null;
  /** The cycle's day 45 (calendar date). */
  windowEndDate: string | null;
  alreadyRescheduled: boolean;
}

export interface AdminLeaveRequest {
  id: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  adminNote: string | null;
  respondedAt: string | null;
  createdAt: string;
  /** Leave starts in under 24 hours from when it was submitted. */
  isEmergency: boolean;
  /** Patch 10: approved leave — classes still waiting for the parent to pick a new date. */
  waitingForParents: number;
  /** Pending only: what approving would do. Null if it could not be worked out. */
  impact: {
    moving: number;
    /** Patch 10: hand-picked-dates classes that would wait for the parent's new date. */
    holding: number;
    excused: number;
    tooSoon: number;
    /** Null if the class list could not be loaded. */
    classes: AdminLeaveClass[] | null;
  } | null;
  teacher: {
    id: string;
    firstName: string;
    lastName: string;
    visibleName: string | null;
    email: string;
  };
}

export function useAdminLeaveRequests() {
  const [requests, setRequests] = useState<AdminLeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    load();
  }, []);

  useAutoRefresh(() => load(), { paths: ["/api/admin/leave-requests"] });

  async function load() {
    try {
      if (!isBackgroundRefresh()) setLoading(true);

      const res = await fetch("/api/admin/leave-requests");
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to fetch leave requests");
      }

      setRequests(data.requests);
    } catch (err) {
      console.error(err);
      setError("Unable to load leave requests.");
    } finally {
      setLoading(false);
    }
  }

  /** Resolves true when the decision was saved. */
  async function respond(
    requestId: string,
    action: "APPROVE" | "REJECT",
    adminNote?: string,
    override?: boolean,
  ): Promise<boolean> {
    setBusyId(requestId);
    setError("");

    try {
      const res = await fetch(`/api/admin/leave-requests/${requestId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, adminNote, override }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to update leave request");
      }

      setRequests((current) =>
        current.map((r) => (r.id === requestId ? { ...r, ...data.request, impact: null } : r)),
      );

      // Approving moves classes, which changes what other pending leaves would do.
      if (action === "APPROVE") await load();

      return true;
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Failed to update leave request.");

      return false;
    } finally {
      setBusyId(null);
    }
  }

  return {
    requests,
    loading,
    error,
    busyId,
    approve: (id: string, override = false) => respond(id, "APPROVE", undefined, override),
    reject: (id: string, note?: string) => respond(id, "REJECT", note),
  };
}
