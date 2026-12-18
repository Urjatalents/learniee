"use client";

import { useCallback, useEffect, useState } from "react";

import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";
import { isBackgroundRefresh } from "@/lib/refreshBus";

export interface ParentLeaveItem {
  id: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  adminNote: string | null;
  student: { firstName: string; visibleName: string | null };
}

export function useParentLeaves() {
  const [leaves, setLeaves] = useState<ParentLeaveItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      if (!isBackgroundRefresh()) setLoading(true);

      const res = await fetch("/api/parent/leaves", { cache: "no-store" });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Failed to load leave.");

      setLeaves(data.leaves ?? []);
    } catch (err) {
      console.error(err);
      setError("Unable to load your leave.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useAutoRefresh(() => load(), { paths: ["/api/parent/leaves"] });

  /** Resolves true when the request was sent to Admin. */
  async function submit(input: {
    studentId: string;
    startDate: string;
    endDate: string;
    reason: string;
  }): Promise<boolean> {
    setError("");
    setSubmitting(true);

    try {
      const res = await fetch("/api/parent/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Failed to send leave request.");

      await load();

      return true;
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Failed to send leave request.");
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  /** Withdraws a still-pending request. Resolves true when it was withdrawn. */
  async function cancel(leaveId: string): Promise<boolean> {
    setError("");
    setBusyId(leaveId);

    try {
      const res = await fetch(`/api/parent/leaves/${leaveId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Failed to withdraw leave request.");

      await load();

      return true;
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Failed to withdraw leave request.");
      return false;
    } finally {
      setBusyId(null);
    }
  }

  return { leaves, loading, error, submitting, busyId, submit, cancel };
}
