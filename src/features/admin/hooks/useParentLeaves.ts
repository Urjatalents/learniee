"use client";

import { useEffect, useState } from "react";

import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";
import { isBackgroundRefresh } from "@/lib/refreshBus";

export interface AdminParentLeave {
  id: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  adminNote: string | null;
  respondedAt: string | null;
  createdAt: string;
  /** Leave starts in under 24 hours from when it was requested. */
  isEmergency: boolean;
  /** Pending only: what approving would do. Null if it could not be worked out. */
  impact: { moving: number; holding: number; excused: number } | null;
  student: { firstName: string; visibleName: string | null };
  parent: {
    id: string;
    firstName: string;
    lastName: string;
    visibleName: string | null;
    email: string;
  };
}

export function useAdminParentLeaves() {
  const [requests, setRequests] = useState<AdminParentLeave[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    load();
  }, []);

  useAutoRefresh(() => load(), { paths: ["/api/admin/parent-leaves"] });

  async function load() {
    try {
      if (!isBackgroundRefresh()) setLoading(true);

      const res = await fetch("/api/admin/parent-leaves");
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Failed to fetch parent leave requests");

      setRequests(data.requests);
    } catch (err) {
      console.error(err);
      setError("Unable to load student leave requests.");
    } finally {
      setLoading(false);
    }
  }

  /** Resolves true when the decision was saved. */
  async function respond(
    leaveId: string,
    action: "APPROVE" | "REJECT",
    adminNote?: string,
    override?: boolean,
  ): Promise<boolean> {
    setBusyId(leaveId);
    setError("");

    try {
      const res = await fetch(`/api/admin/parent-leaves/${leaveId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, adminNote, override }),
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Failed to update leave request");

      // Approving moves classes, which changes what other pending leaves would do.
      await load();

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
